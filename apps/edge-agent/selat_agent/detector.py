"""Pure ONNX Runtime YOLO26n Detector with Toggleable Hybrid Dual-Cue Fusion.

Supports:
  - Single-model CCTV mode (hybrid_mode=False, default): runs only yolo26n-head.onnx
    (auto-detects input imgsz e.g. 640 or 960, 1 class 0=head, default conf=0.35).
  - Hybrid close-up / webcam mode (hybrid_mode=True): runs yolo26n-head.onnx +
    yolo26n-coco.onnx (auto-detects COCO imgsz 640, classes 0=person, 24=backpack,
    26=handbag, 56=chair) with Chair & Bag-Aware Suppression and Anti Double-Count Fusion.
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Sequence

import cv2
import numpy as np

try:
    cv2.setNumThreads(1)
except Exception:
    pass

BoxWithScore = tuple[float, float, float, float, float]


@dataclass(frozen=True)
class DetectionResult:
    total_count: int
    head_boxes: list[BoxWithScore]
    fallback_body_boxes: list[BoxWithScore]
    chair_suppressed: int
    hybrid_mode: bool
    inference_ms: float
    ignored_head_boxes: list[BoxWithScore] = field(default_factory=list)
    ignored_body_boxes: list[BoxWithScore] = field(default_factory=list)
    roi_active: bool = False


def apply_roi_filter(
    head_boxes: Sequence[BoxWithScore],
    body_boxes: Sequence[BoxWithScore],
    roi_polygon: Sequence[Sequence[float]] | None,
    orig_w: int,
    orig_h: int,
) -> tuple[
    list[BoxWithScore],
    list[BoxWithScore],
    list[BoxWithScore],
    list[BoxWithScore],
    bool,
]:
    """Filter detections against normalized [0..1] Include Polygon ROI.

    Uses head box center for head_boxes and upper-torso/shoulder anchor (25% down from top)
    for fallback_body_boxes so seated students occluded by desks stay accurately matched.
    """
    if not roi_polygon or len(roi_polygon) < 3 or orig_w <= 0 or orig_h <= 0:
        return list(head_boxes), list(body_boxes), [], [], False

    poly_px = np.array(
        [
            [
                max(0.0, min(1.0, float(pt[0]))) * float(orig_w),
                max(0.0, min(1.0, float(pt[1]))) * float(orig_h),
            ]
            for pt in roi_polygon
            if len(pt) >= 2
        ],
        dtype=np.float32,
    )
    if len(poly_px) < 3:
        return list(head_boxes), list(body_boxes), [], [], False

    poly_cv = poly_px.reshape((-1, 1, 2))
    kept_heads: list[BoxWithScore] = []
    ignored_heads: list[BoxWithScore] = []
    for hb in head_boxes:
        cx = 0.5 * (hb[0] + hb[2])
        cy = 0.5 * (hb[1] + hb[3])
        if cv2.pointPolygonTest(poly_cv, (float(cx), float(cy)), False) >= 0.0:
            kept_heads.append(hb)
        else:
            ignored_heads.append(hb)

    kept_bodies: list[BoxWithScore] = []
    ignored_bodies: list[BoxWithScore] = []
    for bb in body_boxes:
        cx = 0.5 * (bb[0] + bb[2])
        cy = bb[1] + 0.25 * max(1.0, bb[3] - bb[1])
        if cv2.pointPolygonTest(poly_cv, (float(cx), float(cy)), False) >= 0.0:
            kept_bodies.append(bb)
        else:
            ignored_bodies.append(bb)

    return kept_heads, kept_bodies, ignored_heads, ignored_bodies, True


def box_iou(
    a: tuple[float, float, float, float],
    b: tuple[float, float, float, float],
) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0.0:
        return 0.0
    area_a = max(1.0, (a[2] - a[0]) * (a[3] - a[1]))
    area_b = max(1.0, (b[2] - b[0]) * (b[3] - b[1]))
    return inter / (area_a + area_b - inter)


def letterbox_bgr(
    image_bgr: np.ndarray,
    imgsz: int = 640,
) -> tuple[np.ndarray, float, int, int]:
    """Resize and pad BGR image to (imgsz, imgsz) matching Ultralytics letterbox."""
    orig_h, orig_w = image_bgr.shape[:2]
    gain = min(imgsz / orig_h, imgsz / orig_w)
    new_unpad_w = int(round(orig_w * gain))
    new_unpad_h = int(round(orig_h * gain))

    dw = (imgsz - new_unpad_w) / 2.0
    dh = (imgsz - new_unpad_h) / 2.0

    if (orig_w, orig_h) != (new_unpad_w, new_unpad_h):
        resized = cv2.resize(
            image_bgr, (new_unpad_w, new_unpad_h), interpolation=cv2.INTER_LINEAR
        )
    else:
        resized = image_bgr

    top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
    left, right = int(round(dw - 0.1)), int(round(dw + 0.1))
    padded = cv2.copyMakeBorder(
        resized,
        top,
        bottom,
        left,
        right,
        cv2.BORDER_CONSTANT,
        value=(114, 114, 114),
    )

    rgb = padded[:, :, ::-1]
    chw = np.transpose(rgb, (2, 0, 1))
    tensor = np.ascontiguousarray(chw, dtype=np.float32) / 255.0
    return tensor[None, ...], gain, left, top


def nms_numpy(
    boxes_xyxy: np.ndarray,
    scores: np.ndarray,
    iou_thres: float = 0.45,
    max_det: int = 300,
) -> np.ndarray:
    """Pure NumPy greedy Non-Maximum Suppression matching torchvision.ops.nms."""
    if len(boxes_xyxy) == 0:
        return np.empty((0,), dtype=np.int64)

    x1 = boxes_xyxy[:, 0]
    y1 = boxes_xyxy[:, 1]
    x2 = boxes_xyxy[:, 2]
    y2 = boxes_xyxy[:, 3]
    areas = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)

    order = scores.argsort()[::-1]
    if len(order) > 30000:
        order = order[:30000]

    keep: list[int] = []
    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        if len(keep) >= max_det or order.size == 1:
            break

        rest = order[1:]
        xx1 = np.maximum(x1[i], x1[rest])
        yy1 = np.maximum(y1[i], y1[rest])
        xx2 = np.minimum(x2[i], x2[rest])
        yy2 = np.minimum(y2[i], y2[rest])

        w = np.maximum(0.0, xx2 - xx1)
        h = np.maximum(0.0, yy2 - yy1)
        inter = w * h
        union = areas[i] + areas[rest] - inter
        iou = np.where(union > 0.0, inter / union, 0.0)

        order = rest[iou <= iou_thres]

    return np.array(keep, dtype=np.int64)


def decode_raw_yolo_output(
    raw_output: np.ndarray,
    *,
    orig_w: int,
    orig_h: int,
    gain: float,
    pad_x: int,
    pad_y: int,
    conf_thres: float = 0.25,
    iou_thres: float = 0.50,
    target_classes: Sequence[int] | None = None,
    max_det: int = 300,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Decode raw YOLO ONNX tensor [1, 4+nc, 8400] -> (xyxy, conf, cls_ids)."""
    pred = raw_output[0] if raw_output.ndim == 3 else raw_output

    # End-to-end format [N, 6] fallback if an e2e ONNX is ever supplied
    if pred.ndim == 2 and pred.shape[1] == 6 and pred.shape[0] <= 1000:
        mask = pred[:, 4] >= conf_thres
        if target_classes is not None:
            mask &= np.isin(pred[:, 5].astype(np.int64), list(target_classes))
        kept = pred[mask][:max_det]
        if len(kept) == 0:
            return (
                np.zeros((0, 4), dtype=np.float32),
                np.zeros((0,), dtype=np.float32),
                np.zeros((0,), dtype=np.int64),
            )
        xyxy = kept[:, :4].copy()
        xyxy[:, [0, 2]] = np.clip((xyxy[:, [0, 2]] - pad_x) / gain, 0.0, float(orig_w))
        xyxy[:, [1, 3]] = np.clip((xyxy[:, [1, 3]] - pad_y) / gain, 0.0, float(orig_h))
        return xyxy, kept[:, 4], kept[:, 5].astype(np.int64)

    # Standard raw YOLO head [4+nc, 8400] -> transpose to [8400, 4+nc]
    if pred.shape[0] < pred.shape[1]:
        pred = pred.T

    boxes_cxcywh = pred[:, :4]
    class_scores = pred[:, 4:]
    num_classes = class_scores.shape[1]

    allowed = (
        list(target_classes)
        if target_classes is not None
        else list(range(num_classes))
    )

    subset_scores = class_scores[:, allowed]
    best_rel_idx = np.argmax(subset_scores, axis=1)
    best_scores = subset_scores[np.arange(len(subset_scores)), best_rel_idx]
    best_cls = np.array([allowed[i] for i in best_rel_idx], dtype=np.int64)

    mask = best_scores >= conf_thres
    if not np.any(mask):
        return (
            np.zeros((0, 4), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
            np.zeros((0,), dtype=np.int64),
        )

    b_cxcywh = boxes_cxcywh[mask]
    scores = best_scores[mask]
    cls_ids = best_cls[mask]

    half_w = 0.5 * b_cxcywh[:, 2]
    half_h = 0.5 * b_cxcywh[:, 3]
    xyxy = np.stack(
        [
            b_cxcywh[:, 0] - half_w,
            b_cxcywh[:, 1] - half_h,
            b_cxcywh[:, 0] + half_w,
            b_cxcywh[:, 1] + half_h,
        ],
        axis=1,
    )

    # Class-offset NMS (matches Ultralytics batched_nms with max_wh = 7680)
    offsets = cls_ids.astype(np.float32) * 7680.0
    shifted_xyxy = xyxy + offsets[:, None]
    keep = nms_numpy(shifted_xyxy, scores, iou_thres=iou_thres, max_det=max_det)

    xyxy = xyxy[keep]
    scores = scores[keep]
    cls_ids = cls_ids[keep]

    xyxy[:, [0, 2]] = np.clip((xyxy[:, [0, 2]] - pad_x) / gain, 0.0, float(orig_w))
    xyxy[:, [1, 3]] = np.clip((xyxy[:, [1, 3]] - pad_y) / gain, 0.0, float(orig_h))
    return xyxy, scores, cls_ids


def fuse_head_and_person(
    head_xyxy: np.ndarray,
    head_conf: np.ndarray,
    person_xyxy: np.ndarray,
    person_conf: np.ndarray,
    chair_xyxy: np.ndarray,
    chair_conf: np.ndarray,
    bag_xyxy: np.ndarray | None = None,
    bag_conf: np.ndarray | None = None,
    conf_person_fallback: float = 0.45,
    min_scale_ratio: float = 0.15,
    top_fraction: float = 0.65,
) -> tuple[list[BoxWithScore], list[BoxWithScore], int]:
    """Hybrid Dual-Cue Fusion + Chair & Bag-Aware Suppression."""
    raw_persons = [(*b.tolist(), float(s)) for b, s in zip(person_xyxy, person_conf)]
    chairs = [
        (*b.tolist(), float(s))
        for b, s in zip(chair_xyxy, chair_conf)
        if float(s) >= 0.40
    ]
    bags = (
        [
            (*b.tolist(), float(s))
            for b, s in zip(bag_xyxy, bag_conf)
            if float(s) >= 0.22
        ]
        if (bag_xyxy is not None and bag_conf is not None and len(bag_xyxy) > 0)
        else []
    )
    suppressed = 0

    valid_persons: list[BoxWithScore] = []
    for p in raw_persons:
        pb = (float(p[0]), float(p[1]), float(p[2]), float(p[3]))
        ps = float(p[4])
        is_chair = False
        for c in chairs:
            cb = (float(c[0]), float(c[1]), float(c[2]), float(c[3]))
            cs = float(c[4])
            if box_iou(pb, cb) >= 0.45 and (cs >= ps - 0.05 or cs >= 0.50):
                is_chair = True
                break
        if is_chair:
            suppressed += 1
        else:
            valid_persons.append((*pb, ps))

    heads: list[BoxWithScore] = []
    for hb, hs_raw in zip(head_xyxy, head_conf):
        hx1, hy1, hx2, hy2 = (
            float(hb[0]),
            float(hb[1]),
            float(hb[2]),
            float(hb[3]),
        )
        hs = float(hs_raw)
        hcx, hcy = 0.5 * (hx1 + hx2), 0.5 * (hy1 + hy2)

        in_any_person = any(
            (
                p[0] <= hcx <= p[2]
                and p[1] - 0.15 * (p[3] - p[1]) <= hcy <= p[3]
            )
            for p in valid_persons
            if p[4] >= 0.35
        )

        is_distractor = False
        if not in_any_person:
            if hs < 0.62 and chairs:
                for cx1, cy1, cx2, cy2, cs in chairs:
                    if cs < 0.45:
                        continue
                    cw, ch = max(1.0, cx2 - cx1), max(1.0, cy2 - cy1)
                    if (cx1 - 0.05 * cw <= hcx <= cx2 + 0.05 * cw) and (
                        cy1 - 0.10 * ch <= hcy <= cy1 + 0.55 * ch
                    ):
                        is_distractor = True
                        break
            if not is_distractor and hs < 0.68 and bags:
                h_box = (hx1, hy1, hx2, hy2)
                for bx1, by1, bx2, by2, _ in bags:
                    bw, bh = max(1.0, bx2 - bx1), max(1.0, by2 - by1)
                    inside_bag = (
                        (bx1 - 0.05 * bw <= hcx <= bx2 + 0.05 * bw)
                        and (by1 - 0.05 * bh <= hcy <= by2 + 0.05 * bh)
                    )
                    if inside_bag or box_iou(h_box, (bx1, by1, bx2, by2)) >= 0.30:
                        is_distractor = True
                        break
        if is_distractor:
            suppressed += 1
        else:
            heads.append((hx1, hy1, hx2, hy2, hs))

    fallback: list[BoxWithScore] = []
    for px1, py1, px2, py2, ps in valid_persons:
        if ps < conf_person_fallback:
            continue
        pw = max(1.0, px2 - px1)
        ph = max(1.0, py2 - py1)

        matched = False
        for hx1, hy1, hx2, hy2, _ in heads:
            hcx = 0.5 * (hx1 + hx2)
            hcy = 0.5 * (hy1 + hy2)
            hw = hx2 - hx1

            in_x = (px1 - 0.08 * pw) <= hcx <= (px2 + 0.08 * pw)
            in_y = (py1 - 0.15 * ph) <= hcy <= (py1 + top_fraction * ph)
            scale_ok = (hw / pw) >= min_scale_ratio

            if in_x and in_y and scale_ok:
                matched = True
                break

        if not matched:
            fallback.append((px1, py1, px2, py2, ps))

    return heads, fallback, suppressed


def draw_detections(
    image_bgr: np.ndarray,
    result: DetectionResult,
    *,
    roi_polygon: Sequence[Sequence[float]] | None = None,
    extra_subtitle: str | None = None,
) -> np.ndarray:
    """Draw bounding boxes, dimmed Include Polygon ROI, ignored boxes, and live stats overlay."""
    out = image_bgr.copy()
    h, w = out.shape[:2]
    thick = max(2, round(min(w, h) / 360))
    font_scale = max(0.45, min(w, h) / 1400)

    green = (0, 225, 80)
    green_bg = (0, 135, 45)
    cyan = (245, 190, 0)
    cyan_bg = (155, 105, 0)
    grey = (185, 195, 208)
    grey_bg = (68, 76, 90)
    roi_line = (234, 159, 21)
    white = (255, 255, 255)
    navy = (55, 35, 22)

    if roi_polygon and len(roi_polygon) >= 3:
        poly_pts = np.array(
            [
                [
                    int(round(max(0.0, min(1.0, float(pt[0]))) * w)),
                    int(round(max(0.0, min(1.0, float(pt[1]))) * h)),
                ]
                for pt in roi_polygon
                if len(pt) >= 2
            ],
            dtype=np.int32,
        )
        if len(poly_pts) >= 3:
            mask = np.zeros((h, w), dtype=np.uint8)
            cv2.fillPoly(mask, [poly_pts], 255)
            outside = mask == 0
            dimmed = np.full_like(out, (28, 22, 16))
            blended = cv2.addWeighted(out, 0.56, dimmed, 0.44, 0)
            out[outside] = blended[outside]
            cv2.polylines(
                out, [poly_pts.reshape((-1, 1, 2))], True, roi_line, thick + 1, cv2.LINE_AA
            )

    ignored_all = list(result.ignored_head_boxes) + list(result.ignored_body_boxes)
    for x1, y1, x2, y2, sc in ignored_all:
        p1 = (int(round(x1)), int(round(y1)))
        p2 = (int(round(x2)), int(round(y2)))
        cv2.rectangle(out, p1, p2, grey, max(1, thick - 1))
        lbl = f"diabaikan {sc:.2f}"
        (tw, th), _ = cv2.getTextSize(
            lbl, cv2.FONT_HERSHEY_SIMPLEX, font_scale * 0.78, 1
        )
        ty = max(th + 4, p1[1] - 2)
        cv2.rectangle(
            out, (p1[0], ty - th - 4), (p1[0] + tw + 4, ty + 2), grey_bg, -1
        )
        cv2.putText(
            out,
            lbl,
            (p1[0] + 2, ty - 2),
            cv2.FONT_HERSHEY_SIMPLEX,
            font_scale * 0.78,
            white,
            1,
            cv2.LINE_AA,
        )

    for x1, y1, x2, y2, sc in result.fallback_body_boxes:
        p1 = (int(round(x1)), int(round(y1)))
        p2 = (int(round(x2)), int(round(y2)))
        cv2.rectangle(out, p1, p2, cyan, thick + 1)
        lbl = f"body {sc:.2f}"
        (tw, th), _ = cv2.getTextSize(
            lbl, cv2.FONT_HERSHEY_SIMPLEX, font_scale * 0.85, 1
        )
        ty = max(th + 6, p1[1] - 2)
        cv2.rectangle(
            out, (p1[0], ty - th - 4), (p1[0] + tw + 6, ty + 2), cyan_bg, -1
        )
        cv2.putText(
            out,
            lbl,
            (p1[0] + 3, ty - 2),
            cv2.FONT_HERSHEY_SIMPLEX,
            font_scale * 0.85,
            white,
            1,
            cv2.LINE_AA,
        )

    for x1, y1, x2, y2, sc in result.head_boxes:
        p1 = (int(round(x1)), int(round(y1)))
        p2 = (int(round(x2)), int(round(y2)))
        cv2.rectangle(out, p1, p2, green, thick)
        lbl = f"head {sc:.2f}"
        (tw, th), _ = cv2.getTextSize(
            lbl, cv2.FONT_HERSHEY_SIMPLEX, font_scale * 0.82, 1
        )
        ty = max(th + 4, p1[1] - 2)
        cv2.rectangle(
            out, (p1[0], ty - th - 4), (p1[0] + tw + 4, ty + 2), green_bg, -1
        )
        cv2.putText(
            out,
            lbl,
            (p1[0] + 2, ty - 2),
            cv2.FONT_HERSHEY_SIMPLEX,
            font_scale * 0.82,
            white,
            1,
            cv2.LINE_AA,
        )

    mode_str = "HYBRID ON (Head+Body+Chair)" if result.hybrid_mode else "CCTV HEAD-ONLY"
    roi_ignored_n = len(result.ignored_head_boxes) + len(result.ignored_body_boxes)
    roi_str = (
        f" | ROI Aktif (diabaikan: {roi_ignored_n})"
        if result.roi_active
        else ""
    )
    count_detail = (
        f"(Head: {len(result.head_boxes)} | +Body: {len(result.fallback_body_boxes)})"
        if result.hybrid_mode
        else f"(Head: {len(result.head_boxes)})"
    )
    line1 = (
        f"SELAT: {result.total_count} orang "
        f"{count_detail} "
        f"| {mode_str}{roi_str} | {result.inference_ms:.0f} ms"
    )
    line2 = extra_subtitle or "[H] Toggle Hybrid  |  [S] Kirim ke Server  |  [Q] Keluar"

    b_scale = max(0.45, min(0.72, w / 1200))
    (bw1, bh1), _ = cv2.getTextSize(line1, cv2.FONT_HERSHEY_SIMPLEX, b_scale, 2)
    (bw2, bh2), _ = cv2.getTextSize(
        line2, cv2.FONT_HERSHEY_SIMPLEX, b_scale * 0.82, 1
    )
    max_text_w = max(120, w - 48)
    if max(bw1, bw2) > max_text_w:
        shrink = max_text_w / float(max(bw1, bw2))
        b_scale = max(0.30, b_scale * shrink)
        (bw1, bh1), _ = cv2.getTextSize(line1, cv2.FONT_HERSHEY_SIMPLEX, b_scale, 1)
        (bw2, bh2), _ = cv2.getTextSize(
            line2, cv2.FONT_HERSHEY_SIMPLEX, b_scale * 0.85, 1
        )
        hud_thick = 1
    else:
        hud_thick = 2
    box_w = min(w - 20, max(bw1, bw2) + 24)
    box_h = bh1 + bh2 + 28

    cv2.rectangle(out, (10, 10), (10 + box_w, 10 + box_h), navy, -1)
    cv2.rectangle(out, (10, 10), (10 + box_w, 10 + box_h), green, 2)
    cv2.putText(
        out,
        line1,
        (22, 18 + bh1),
        cv2.FONT_HERSHEY_SIMPLEX,
        b_scale,
        white,
        hud_thick,
        cv2.LINE_AA,
    )
    cv2.putText(
        out,
        line2,
        (22, 26 + bh1 + bh2),
        cv2.FONT_HERSHEY_SIMPLEX,
        b_scale * 0.82,
        (190, 235, 255),
        1,
        cv2.LINE_AA,
    )
    return out


class Yolo26OnnxDetector:
    """CPU-optimized ONNX Runtime occupancy counter with runtime HYBRID_MODE toggle."""

    def __init__(
        self,
        head_model_path: str | Path,
        coco_model_path: str | Path | None = None,
        *,
        hybrid_mode: bool = False,
        imgsz: int | None = None,
        conf_head: float = 0.35,
        conf_person_fallback: float = 0.45,
        iou_thres: float = 0.50,
    ) -> None:
        self.head_model_path = Path(head_model_path)
        self.coco_model_path = Path(coco_model_path) if coco_model_path else None
        self.conf_head = conf_head
        self.conf_person_fallback = conf_person_fallback
        self.iou_thres = iou_thres
        self._hybrid_mode = hybrid_mode

        if not self.head_model_path.is_file():
            raise FileNotFoundError(
                f"Model utama tidak ditemukan: {self.head_model_path}"
            )

        import onnxruntime as ort

        self._ort = ort
        sess_opts = ort.SessionOptions()
        sess_opts.graph_optimization_level = (
            ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        )
        # Keep thread pool tiny (2 intra, 1 inter, sequential) & non-spinning for low-spec CCTV PCs
        sess_opts.intra_op_num_threads = max(
            1, int(os.getenv("SELAT_ORT_INTRA_THREADS", "2"))
        )
        sess_opts.inter_op_num_threads = 1
        sess_opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        # Disable BFCArena & mem_pattern pre-allocation (saves ~80-115 MB permanent RAM)
        sess_opts.enable_cpu_mem_arena = False
        sess_opts.enable_mem_pattern = False
        sess_opts.add_session_config_entry(
            "session.intra_op.allow_spinning", "0"
        )
        sess_opts.add_session_config_entry(
            "session.inter_op.allow_spinning", "0"
        )

        self._sess_opts = sess_opts
        self._providers = ["CPUExecutionProvider"]

        self._head_session: Any = ort.InferenceSession(
            str(self.head_model_path),
            sess_options=self._sess_opts,
            providers=self._providers,
        )
        head_input = self._head_session.get_inputs()[0]
        self._head_input_name = head_input.name
        detected_head_imgsz = self._read_model_imgsz(head_input.shape, default=640)
        self.imgsz = int(imgsz) if imgsz is not None else detected_head_imgsz

        self._coco_session: Any = None
        self._coco_input_name: str | None = None
        self._coco_imgsz: int = 640

        if self._hybrid_mode:
            self._ensure_coco_loaded()

    @staticmethod
    def _read_model_imgsz(shape: Any, default: int = 640) -> int:
        if (
            isinstance(shape, (list, tuple))
            and len(shape) >= 4
            and isinstance(shape[2], int)
            and shape[2] > 0
        ):
            return int(shape[2])
        return default

    def close(self) -> None:
        """Explicitly release C++ ONNX Runtime sessions so RAM can be reclaimed immediately."""
        self._coco_session = None
        self._coco_input_name = None
        self._head_session = None

    def _ensure_coco_loaded(self) -> bool:
        if self._coco_session is not None:
            return True
        if not self.coco_model_path or not self.coco_model_path.is_file():
            return False
        self._coco_session = self._ort.InferenceSession(
            str(self.coco_model_path),
            sess_options=self._sess_opts,
            providers=self._providers,
        )
        coco_input = self._coco_session.get_inputs()[0]
        self._coco_input_name = coco_input.name
        self._coco_imgsz = self._read_model_imgsz(coco_input.shape, default=640)
        return True

    @property
    def hybrid_mode(self) -> bool:
        return self._hybrid_mode

    @hybrid_mode.setter
    def hybrid_mode(self, enabled: bool) -> None:
        if enabled:
            if not self._ensure_coco_loaded():
                raise FileNotFoundError(
                    f"Model COCO fallback tidak ditemukan untuk HYBRID_MODE: {self.coco_model_path}"
                )
            self._hybrid_mode = True
        else:
            self._hybrid_mode = False
            # Release second ONNX session thread when running lightweight Head-Only mode
            self._coco_session = None
            self._coco_input_name = None

    def infer(
        self,
        frame_bgr: np.ndarray,
        *,
        roi_polygon: Sequence[Sequence[float]] | None = None,
    ) -> DetectionResult:
        t0 = time.perf_counter()
        orig_h, orig_w = frame_bgr.shape[:2]

        blob, gain, pad_x, pad_y = letterbox_bgr(frame_bgr, imgsz=self.imgsz)

        head_raw = self._head_session.run(
            None, {self._head_input_name: blob}
        )[0]
        h_xyxy, h_conf, _ = decode_raw_yolo_output(
            head_raw,
            orig_w=orig_w,
            orig_h=orig_h,
            gain=gain,
            pad_x=pad_x,
            pad_y=pad_y,
            conf_thres=self.conf_head,
            iou_thres=self.iou_thres,
            target_classes=[0],
        )

        if not self._hybrid_mode or not self._ensure_coco_loaded():
            raw_heads: list[BoxWithScore] = [
                (float(b[0]), float(b[1]), float(b[2]), float(b[3]), float(s))
                for b, s in zip(h_xyxy, h_conf)
            ]
            heads, bodies, ign_h, ign_b, roi_active = apply_roi_filter(
                raw_heads, [], roi_polygon, orig_w, orig_h
            )
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            return DetectionResult(
                total_count=len(heads),
                head_boxes=heads,
                fallback_body_boxes=bodies,
                chair_suppressed=0,
                hybrid_mode=False,
                inference_ms=elapsed_ms,
                ignored_head_boxes=ign_h,
                ignored_body_boxes=ign_b,
                roi_active=roi_active,
            )

        assert self._coco_session is not None and self._coco_input_name is not None
        if self._coco_imgsz == self.imgsz:
            coco_blob, c_gain, c_pad_x, c_pad_y = blob, gain, pad_x, pad_y
        else:
            coco_blob, c_gain, c_pad_x, c_pad_y = letterbox_bgr(
                frame_bgr, imgsz=self._coco_imgsz
            )
        coco_raw = self._coco_session.run(
            None, {self._coco_input_name: coco_blob}
        )[0]
        c_all_xyxy, c_all_conf, c_all_cls = decode_raw_yolo_output(
            coco_raw,
            orig_w=orig_w,
            orig_h=orig_h,
            gain=c_gain,
            pad_x=c_pad_x,
            pad_y=c_pad_y,
            conf_thres=0.22,
            iou_thres=self.iou_thres,
            target_classes=[0, 24, 26, 56],
        )

        person_mask = c_all_cls == 0
        chair_mask = c_all_cls == 56
        bag_mask = (c_all_cls == 24) | (c_all_cls == 26)

        raw_heads, raw_fallback, suppressed = fuse_head_and_person(
            head_xyxy=h_xyxy,
            head_conf=h_conf,
            person_xyxy=c_all_xyxy[person_mask],
            person_conf=c_all_conf[person_mask],
            chair_xyxy=c_all_xyxy[chair_mask],
            chair_conf=c_all_conf[chair_mask],
            bag_xyxy=c_all_xyxy[bag_mask],
            bag_conf=c_all_conf[bag_mask],
            conf_person_fallback=self.conf_person_fallback,
        )
        heads, fallback, ign_h, ign_b, roi_active = apply_roi_filter(
            raw_heads, raw_fallback, roi_polygon, orig_w, orig_h
        )

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return DetectionResult(
            total_count=len(heads) + len(fallback),
            head_boxes=heads,
            fallback_body_boxes=fallback,
            chair_suppressed=suppressed,
            hybrid_mode=True,
            inference_ms=elapsed_ms,
            ignored_head_boxes=ign_h,
            ignored_body_boxes=ign_b,
            roi_active=roi_active,
        )
