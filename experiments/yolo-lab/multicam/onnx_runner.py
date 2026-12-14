"""Standalone Pure-ONNX CPU Detector for SELAT YOLO Lab.

Matches apps/edge-agent/selat_agent/detector.py thread & preprocessing parity
while auto-detecting imgsz (e.g. 640 or 960) and supporting both raw YOLO heads
([1, 4+nc, N]) and end-to-end NMS-free heads ([1, 300, 6]).
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import cv2
import numpy as np

BoxWithScore = tuple[float, float, float, float, float]


@dataclass(frozen=True)
class LabDetectionResult:
    total_count: int
    head_boxes: list[BoxWithScore]
    fallback_body_boxes: list[BoxWithScore]
    chair_suppressed: int
    hybrid_mode: bool
    inference_ms: float
    imgsz: int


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
    iou_thres: float = 0.50,
    max_det: int = 300,
) -> np.ndarray:
    """Pure NumPy greedy Non-Maximum Suppression."""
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


def decode_yolo_onnx(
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
    """Decode raw [1, 4+nc, N] or end-to-end [1, K, 6] YOLO ONNX output."""
    pred = raw_output[0] if raw_output.ndim == 3 else raw_output

    # End-to-end NMS-free format [K, 6] (x1, y1, x2, y2, conf, cls)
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
        scores = kept[:, 4].astype(np.float32)
        cls_ids = kept[:, 5].astype(np.int64)
        # Apply optional lightweight NMS if iou_thres < 0.99 to merge overlapping e2e duplicates
        if iou_thres < 0.99 and len(xyxy) > 1:
            offsets = cls_ids.astype(np.float32) * 7680.0
            keep = nms_numpy(xyxy + offsets[:, None], scores, iou_thres=iou_thres, max_det=max_det)
            xyxy, scores, cls_ids = xyxy[keep], scores[keep], cls_ids[keep]
        xyxy[:, [0, 2]] = np.clip((xyxy[:, [0, 2]] - pad_x) / gain, 0.0, float(orig_w))
        xyxy[:, [1, 3]] = np.clip((xyxy[:, [1, 3]] - pad_y) / gain, 0.0, float(orig_h))
        return xyxy, scores, cls_ids

    # Standard raw YOLO head [4+nc, N] -> transpose to [N, 4+nc]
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

    offsets = cls_ids.astype(np.float32) * 7680.0
    keep = nms_numpy(xyxy + offsets[:, None], scores, iou_thres=iou_thres, max_det=max_det)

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
    conf_person_fallback: float = 0.45,
    min_scale_ratio: float = 0.15,
    top_fraction: float = 0.65,
) -> tuple[list[BoxWithScore], list[BoxWithScore], int]:
    """Hybrid Dual-Cue Fusion + Chair-Aware Suppression matching Edge Agent."""
    raw_persons = [(*b.tolist(), float(s)) for b, s in zip(person_xyxy, person_conf)]
    chairs = [
        (*b.tolist(), float(s))
        for b, s in zip(chair_xyxy, chair_conf)
        if float(s) >= 0.40
    ]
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
        hx1, hy1, hx2, hy2 = (float(hb[0]), float(hb[1]), float(hb[2]), float(hb[3]))
        hs = float(hs_raw)
        hcx, hcy = 0.5 * (hx1 + hx2), 0.5 * (hy1 + hy2)

        is_empty_headrest = False
        if hs < 0.62 and chairs:
            in_any_person = any(
                (
                    p[0] <= hcx <= p[2]
                    and p[1] - 0.15 * (p[3] - p[1]) <= hcy <= p[3]
                )
                for p in valid_persons
                if p[4] >= 0.35
            )
            if not in_any_person:
                for cx1, cy1, cx2, cy2, cs in chairs:
                    if cs < 0.45:
                        continue
                    cw, ch = max(1.0, cx2 - cx1), max(1.0, cy2 - cy1)
                    if (cx1 - 0.05 * cw <= hcx <= cx2 + 0.05 * cw) and (
                        cy1 - 0.10 * ch <= hcy <= cy1 + 0.40 * ch
                    ):
                        is_empty_headrest = True
                        break
        if is_empty_headrest:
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


class LabOnnxDetector:
    """CPU ONNX Runtime detector with automatic imgsz detection and Edge Agent parity."""

    def __init__(
        self,
        head_model_path: str | Path,
        coco_model_path: str | Path | None = None,
        *,
        hybrid_mode: bool = False,
        imgsz: int | None = None,
        conf_head: float = 0.25,
        conf_person_fallback: float = 0.45,
        iou_thres: float = 0.50,
        intra_threads: int | None = None,
    ) -> None:
        self.head_model_path = Path(head_model_path)
        self.coco_model_path = Path(coco_model_path) if coco_model_path else None
        self.conf_head = conf_head
        self.conf_person_fallback = conf_person_fallback
        self.iou_thres = iou_thres
        self._hybrid_mode = hybrid_mode

        if not self.head_model_path.is_file():
            raise FileNotFoundError(f"Model ONNX tidak ditemukan: {self.head_model_path}")

        import onnxruntime as ort

        self._ort = ort
        sess_opts = ort.SessionOptions()
        sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        sess_opts.intra_op_num_threads = max(
            1,
            intra_threads
            if intra_threads is not None
            else int(os.getenv("SELAT_ORT_INTRA_THREADS", "2")),
        )
        sess_opts.inter_op_num_threads = 1
        sess_opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        sess_opts.enable_cpu_mem_arena = False
        sess_opts.enable_mem_pattern = False
        sess_opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
        sess_opts.add_session_config_entry("session.inter_op.allow_spinning", "0")

        self._sess_opts = sess_opts
        self._providers = ["CPUExecutionProvider"]

        self._head_session: Any = ort.InferenceSession(
            str(self.head_model_path),
            sess_options=self._sess_opts,
            providers=self._providers,
        )
        head_input = self._head_session.get_inputs()[0]
        self._head_input_name = head_input.name
        detected_imgsz = 640
        if (
            isinstance(head_input.shape, (list, tuple))
            and len(head_input.shape) >= 4
            and isinstance(head_input.shape[2], int)
            and head_input.shape[2] > 0
        ):
            detected_imgsz = int(head_input.shape[2])
        self.imgsz = int(imgsz) if imgsz is not None else detected_imgsz

        self._coco_session: Any = None
        self._coco_input_name: str | None = None
        self._coco_imgsz: int = 640
        if self._hybrid_mode:
            self._ensure_coco_loaded()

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
        inp = self._coco_session.get_inputs()[0]
        self._coco_input_name = inp.name
        if (
            isinstance(inp.shape, (list, tuple))
            and len(inp.shape) >= 4
            and isinstance(inp.shape[2], int)
            and inp.shape[2] > 0
        ):
            self._coco_imgsz = int(inp.shape[2])
        return True

    def close(self) -> None:
        self._coco_session = None
        self._coco_input_name = None
        self._head_session = None

    def infer(
        self,
        frame_bgr: np.ndarray,
        *,
        conf_head: float | None = None,
        iou_thres: float | None = None,
        hybrid_mode: bool | None = None,
    ) -> LabDetectionResult:
        t0 = time.perf_counter()
        orig_h, orig_w = frame_bgr.shape[:2]
        use_conf = self.conf_head if conf_head is None else float(conf_head)
        use_iou = self.iou_thres if iou_thres is None else float(iou_thres)
        use_hybrid = self._hybrid_mode if hybrid_mode is None else bool(hybrid_mode)

        blob, gain, pad_x, pad_y = letterbox_bgr(frame_bgr, imgsz=self.imgsz)
        head_raw = self._head_session.run(None, {self._head_input_name: blob})[0]
        h_xyxy, h_conf, _ = decode_yolo_onnx(
            head_raw,
            orig_w=orig_w,
            orig_h=orig_h,
            gain=gain,
            pad_x=pad_x,
            pad_y=pad_y,
            conf_thres=use_conf,
            iou_thres=use_iou,
            target_classes=[0],
        )

        if not use_hybrid or not self._ensure_coco_loaded():
            heads: list[BoxWithScore] = [
                (float(b[0]), float(b[1]), float(b[2]), float(b[3]), float(s))
                for b, s in zip(h_xyxy, h_conf)
            ]
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            return LabDetectionResult(
                total_count=len(heads),
                head_boxes=heads,
                fallback_body_boxes=[],
                chair_suppressed=0,
                hybrid_mode=False,
                inference_ms=elapsed_ms,
                imgsz=self.imgsz,
            )

        assert self._coco_session is not None and self._coco_input_name is not None
        if self._coco_imgsz == self.imgsz:
            coco_blob, c_gain, c_px, c_py = blob, gain, pad_x, pad_y
        else:
            coco_blob, c_gain, c_px, c_py = letterbox_bgr(frame_bgr, imgsz=self._coco_imgsz)

        coco_raw = self._coco_session.run(None, {self._coco_input_name: coco_blob})[0]
        c_all_xyxy, c_all_conf, c_all_cls = decode_yolo_onnx(
            coco_raw,
            orig_w=orig_w,
            orig_h=orig_h,
            gain=c_gain,
            pad_x=c_px,
            pad_y=c_py,
            conf_thres=0.25,
            iou_thres=use_iou,
            target_classes=[0, 56],
        )

        person_mask = c_all_cls == 0
        chair_mask = c_all_cls == 56
        heads, fallback, suppressed = fuse_head_and_person(
            head_xyxy=h_xyxy,
            head_conf=h_conf,
            person_xyxy=c_all_xyxy[person_mask],
            person_conf=c_all_conf[person_mask],
            chair_xyxy=c_all_xyxy[chair_mask],
            chair_conf=c_all_conf[chair_mask],
            conf_person_fallback=self.conf_person_fallback,
        )
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return LabDetectionResult(
            total_count=len(heads) + len(fallback),
            head_boxes=heads,
            fallback_body_boxes=fallback,
            chair_suppressed=suppressed,
            hybrid_mode=True,
            inference_ms=elapsed_ms,
            imgsz=self.imgsz,
        )
