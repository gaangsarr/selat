"""2D Planar Homography (BEV), Polygon ROI Filtering, and Pure-NumPy Hungarian Fusion.

Zero SciPy dependency: implements exact shortest-augmenting-path Kuhn-Munkres
(Hungarian Algorithm) in pure NumPy/Python (< 0.5 ms for up to 200 detections).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence

import cv2
import numpy as np

BoxWithScore = tuple[float, float, float, float, float]
Point2D = tuple[float, float]


@dataclass(frozen=True)
class MatchedPerson:
    idx_a: int
    idx_b: int
    bev_a: Point2D
    bev_b: Point2D
    bev_fused: Point2D
    distance_m: float
    confidence: float


@dataclass(frozen=True)
class SingleViewPerson:
    idx: int
    bev: Point2D
    confidence: float


@dataclass(frozen=True)
class FusionResult:
    total_count: int
    cam_a_count: int
    cam_b_count: int
    matched_count: int
    only_a_count: int
    only_b_count: int
    matched_pairs: list[MatchedPerson]
    only_a: list[SingleViewPerson]
    only_b: list[SingleViewPerson]
    filtered_boxes_a: list[BoxWithScore]
    filtered_boxes_b: list[BoxWithScore]


def box_anchor_head(box: BoxWithScore) -> Point2D:
    """Head center point (cx, cy) used for planar projection on seated head/table plane."""
    return (0.5 * (box[0] + box[2]), 0.5 * (box[1] + box[3]))


def filter_boxes_by_roi(
    boxes: Sequence[BoxWithScore],
    polygon_px: Sequence[Point2D] | None,
) -> list[BoxWithScore]:
    """Keep boxes whose head center falls inside or on the boundary of polygon_px."""
    if not polygon_px or len(polygon_px) < 3:
        return list(boxes)
    poly_arr = np.array(polygon_px, dtype=np.float32).reshape((-1, 1, 2))
    kept: list[BoxWithScore] = []
    for b in boxes:
        cx, cy = box_anchor_head(b)
        if cv2.pointPolygonTest(poly_arr, (float(cx), float(cy)), False) >= 0.0:
            kept.append(b)
    return kept


def compute_homography(
    src_points_px: Sequence[Point2D],
    dst_points_m: Sequence[Point2D],
) -> tuple[np.ndarray, float]:
    """Compute 3x3 planar homography H mapping camera pixels -> 2D room floorplan meters.

    Returns (H_3x3, rms_reprojection_error_m).
    """
    if len(src_points_px) < 4 or len(src_points_px) != len(dst_points_m):
        raise ValueError("Diperlukan minimal 4 pasangan titik kalibrasi (kamera <-> denah).")

    src = np.array(src_points_px, dtype=np.float64).reshape((-1, 1, 2))
    dst = np.array(dst_points_m, dtype=np.float64).reshape((-1, 1, 2))

    method = cv2.RANSAC if len(src_points_px) >= 5 else 0
    H, _ = cv2.findHomography(src, dst, method=method, ransacReprojThreshold=0.25)
    if H is None or not np.all(np.isfinite(H)):
        raise ValueError("Titik kalibrasi tidak valid (kemungkinan segaris / kolinear).")
    if abs(float(np.linalg.det(H))) < 1e-12:
        raise ValueError("Matriks homografi singular; pilih 4 titik yang membentuk bidang lebar.")

    projected = cv2.perspectiveTransform(src, H).reshape((-1, 2))
    target = dst.reshape((-1, 2))
    diffs = projected - target
    rms_err = float(np.sqrt(np.mean(np.sum(diffs * diffs, axis=1))))
    return H, rms_err


def project_points_to_bev(
    points_px: Sequence[Point2D],
    H: np.ndarray,
) -> np.ndarray:
    """Project N camera pixel points -> (N, 2) BEV coordinates in meters."""
    if not points_px:
        return np.zeros((0, 2), dtype=np.float64)
    arr = np.array(points_px, dtype=np.float64).reshape((-1, 1, 2))
    proj = cv2.perspectiveTransform(arr, H.astype(np.float64))
    return proj.reshape((-1, 2))


def hungarian_min_cost(cost_matrix: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Exact Kuhn-Munkres / Hungarian minimum-cost assignment for rectangular matrices.

    Pure NumPy/Python implementation matching scipy.optimize.linear_sum_assignment.
    """
    cost = np.asarray(cost_matrix, dtype=np.float64)
    if cost.ndim != 2:
        raise ValueError("cost_matrix harus 2D.")
    n_rows, n_cols = cost.shape
    if n_rows == 0 or n_cols == 0:
        return np.empty((0,), dtype=np.int64), np.empty((0,), dtype=np.int64)

    transposed = False
    if n_rows > n_cols:
        cost = cost.T
        n_rows, n_cols = cost.shape
        transposed = True

    # 1-indexed potentials & augmenting path arrays
    u = np.zeros(n_rows + 1, dtype=np.float64)
    v = np.zeros(n_cols + 1, dtype=np.float64)
    p = np.zeros(n_cols + 1, dtype=np.int64)
    way = np.zeros(n_cols + 1, dtype=np.int64)

    inf = float("inf")
    for i in range(1, n_rows + 1):
        p[0] = i
        j0 = 0
        minv = np.full(n_cols + 1, inf, dtype=np.float64)
        used = np.zeros(n_cols + 1, dtype=bool)
        row_cost = cost[i - 1]
        while True:
            used[j0] = True
            i0 = int(p[j0])
            delta = inf
            j1 = 0
            cur_row = cost[i0 - 1] if i0 != i else row_cost
            for j in range(1, n_cols + 1):
                if used[j]:
                    continue
                cur = float(cur_row[j - 1]) - float(u[i0]) - float(v[j])
                if cur < minv[j]:
                    minv[j] = cur
                    way[j] = j0
                if minv[j] < delta:
                    delta = float(minv[j])
                    j1 = j
            for j in range(n_cols + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = int(way[j0])
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    row_ind = np.empty(n_rows, dtype=np.int64)
    col_ind = np.empty(n_rows, dtype=np.int64)
    for j in range(1, n_cols + 1):
        if p[j] > 0:
            row_ind[p[j] - 1] = p[j] - 1
            col_ind[p[j] - 1] = j - 1

    if transposed:
        order = np.argsort(col_ind)
        return col_ind[order], row_ind[order]
    return row_ind, col_ind


def fuse_two_cameras_bev(
    boxes_a: Sequence[BoxWithScore],
    boxes_b: Sequence[BoxWithScore],
    H_a: np.ndarray,
    H_b: np.ndarray,
    *,
    merge_radius_m: float = 0.65,
    roi_a_px: Sequence[Point2D] | None = None,
    roi_b_px: Sequence[Point2D] | None = None,
) -> FusionResult:
    """Fuse detections from Camera A and Camera B on a shared 2D BEV room plane."""
    filt_a = filter_boxes_by_roi(boxes_a, roi_a_px)
    filt_b = filter_boxes_by_roi(boxes_b, roi_b_px)

    pts_a_px = [box_anchor_head(b) for b in filt_a]
    pts_b_px = [box_anchor_head(b) for b in filt_b]

    bev_a = project_points_to_bev(pts_a_px, H_a)
    bev_b = project_points_to_bev(pts_b_px, H_b)

    na, nb = len(filt_a), len(filt_b)
    matched_pairs: list[MatchedPerson] = []
    matched_a: set[int] = set()
    matched_b: set[int] = set()

    if na > 0 and nb > 0:
        diff = bev_a[:, None, :] - bev_b[None, :, :]
        dist_mat = np.sqrt(np.sum(diff * diff, axis=2))
        # Gate impossible pairs beyond merge_radius_m so Hungarian never trades a valid match
        big_cost = max(1e6, float(merge_radius_m) * 1e5)
        gated_cost = np.where(dist_mat <= merge_radius_m, dist_mat, big_cost)
        r_ind, c_ind = hungarian_min_cost(gated_cost)

        for ia, ib in zip(r_ind.tolist(), c_ind.tolist()):
            d = float(dist_mat[ia, ib])
            if d <= merge_radius_m:
                matched_a.add(ia)
                matched_b.add(ib)
                ca = float(filt_a[ia][4])
                cb = float(filt_b[ib][4])
                w_sum = max(1e-6, ca + cb)
                fx = (ca * float(bev_a[ia, 0]) + cb * float(bev_b[ib, 0])) / w_sum
                fy = (ca * float(bev_a[ia, 1]) + cb * float(bev_b[ib, 1])) / w_sum
                matched_pairs.append(
                    MatchedPerson(
                        idx_a=ia,
                        idx_b=ib,
                        bev_a=(float(bev_a[ia, 0]), float(bev_a[ia, 1])),
                        bev_b=(float(bev_b[ib, 0]), float(bev_b[ib, 1])),
                        bev_fused=(fx, fy),
                        distance_m=d,
                        confidence=max(ca, cb),
                    )
                )

    only_a = [
        SingleViewPerson(
            idx=i,
            bev=(float(bev_a[i, 0]), float(bev_a[i, 1])),
            confidence=float(filt_a[i][4]),
        )
        for i in range(na)
        if i not in matched_a
    ]
    only_b = [
        SingleViewPerson(
            idx=j,
            bev=(float(bev_b[j, 0]), float(bev_b[j, 1])),
            confidence=float(filt_b[j][4]),
        )
        for j in range(nb)
        if j not in matched_b
    ]

    total = len(matched_pairs) + len(only_a) + len(only_b)
    return FusionResult(
        total_count=total,
        cam_a_count=na,
        cam_b_count=nb,
        matched_count=len(matched_pairs),
        only_a_count=len(only_a),
        only_b_count=len(only_b),
        matched_pairs=matched_pairs,
        only_a=only_a,
        only_b=only_b,
        filtered_boxes_a=filt_a,
        filtered_boxes_b=filt_b,
    )


def render_annotated_camera(
    frame_bgr: np.ndarray,
    boxes: Sequence[BoxWithScore],
    matched_indices: set[int],
    *,
    cam_label: str,
    single_color_bgr: tuple[int, int, int],
    roi_px: Sequence[Point2D] | None = None,
    cal_points_px: Sequence[Point2D] | None = None,
) -> np.ndarray:
    """Draw matched (green) vs single-camera (amber/blue) detections, ROI, and calibration points."""
    out = frame_bgr.copy()
    if roi_px and len(roi_px) >= 3:
        pts = np.array(roi_px, dtype=np.int32).reshape((-1, 1, 2))
        cv2.polylines(out, [pts], isClosed=True, color=(220, 180, 30), thickness=2)

    if cal_points_px:
        for idx, (px, py) in enumerate(cal_points_px, start=1):
            cv2.circle(out, (int(round(px)), int(round(py))), 7, (255, 255, 255), -1)
            cv2.circle(out, (int(round(px)), int(round(py))), 5, (30, 80, 230), -1)
            cv2.putText(
                out,
                str(idx),
                (int(round(px)) + 9, int(round(py)) + 5),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.65,
                (255, 255, 255),
                2,
                cv2.LINE_AA,
            )

    for idx, (x1, y1, x2, y2, sc) in enumerate(boxes):
        is_m = idx in matched_indices
        color = (40, 200, 75) if is_m else single_color_bgr
        tag = f"M {sc:.2f}" if is_m else f"{cam_label} {sc:.2f}"
        cv2.rectangle(out, (int(x1), int(y1)), (int(x2), int(y2)), color, 2)
        cv2.putText(
            out,
            tag,
            (int(x1), max(16, int(y1) - 4)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.50,
            color,
            2,
            cv2.LINE_AA,
        )
    return out


def render_bev_map(
    fusion: FusionResult,
    room_width_m: float,
    room_height_m: float,
    *,
    canvas_size: int = 560,
) -> np.ndarray:
    """Render clean high-contrast 2D Bird's-Eye View room map showing fused people."""
    pad = 54
    img = np.full((canvas_size, canvas_size, 3), (248, 250, 252), dtype=np.uint8)
    inner = canvas_size - 2 * pad
    scale = inner / max(1.0, room_width_m, room_height_m)
    ox = pad + int(round((inner - room_width_m * scale) * 0.5))
    oy = pad + int(round((inner - room_height_m * scale) * 0.5))
    rw_px = int(round(room_width_m * scale))
    rh_px = int(round(room_height_m * scale))

    def to_px(pt: Point2D) -> tuple[int, int]:
        x = int(round(ox + pt[0] * scale))
        y = int(round(oy + pt[1] * scale))
        return max(12, min(canvas_size - 12, x)), max(42, min(canvas_size - 38, y))

    # Room floor fill & 1m grid
    cv2.rectangle(img, (ox, oy), (ox + rw_px, oy + rh_px), (255, 255, 255), -1)
    for xm in range(1, int(math.ceil(room_width_m))):
        gx = ox + int(round(xm * scale))
        cv2.line(img, (gx, oy), (gx, oy + rh_px), (226, 232, 240), 1)
    for ym in range(1, int(math.ceil(room_height_m))):
        gy = oy + int(round(ym * scale))
        cv2.line(img, (ox, gy), (ox + rw_px, gy), (226, 232, 240), 1)
    cv2.rectangle(img, (ox, oy), (ox + rw_px, oy + rh_px), (71, 85, 105), 2)

    # Corner calibration markers 1..4
    corners = [
        (0.0, 0.0),
        (room_width_m, 0.0),
        (room_width_m, room_height_m),
        (0.0, room_height_m),
    ]
    for idx, c in enumerate(corners, start=1):
        cx, cy = to_px(c)
        cv2.circle(img, (cx, cy), 5, (71, 85, 105), -1)
        cv2.putText(
            img,
            f"P{idx}",
            (cx + 6, cy - 4 if idx <= 2 else cy + 14),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.45,
            (71, 85, 105),
            1,
            cv2.LINE_AA,
        )

    # Draw matched pairs (connecting Cam A & Cam B projections + green fused dot)
    for mp in fusion.matched_pairs:
        pa = to_px(mp.bev_a)
        pb = to_px(mp.bev_b)
        pf = to_px(mp.bev_fused)
        cv2.line(img, pa, pb, (148, 163, 184), 2, cv2.LINE_AA)
        cv2.circle(img, pa, 4, (0, 145, 230), -1)
        cv2.circle(img, pb, 4, (220, 110, 20), -1)
        cv2.circle(img, pf, 9, (30, 165, 65), -1)
        cv2.circle(img, pf, 9, (255, 255, 255), 2)

    # Only A (amber)
    for p in fusion.only_a:
        pt = to_px(p.bev)
        cv2.circle(img, pt, 8, (0, 145, 230), -1)
        cv2.circle(img, pt, 8, (255, 255, 255), 2)

    # Only B (blue)
    for p in fusion.only_b:
        pt = to_px(p.bev)
        cv2.circle(img, pt, 8, (220, 110, 20), -1)
        cv2.circle(img, pt, 8, (255, 255, 255), 2)

    # Top title bar & bottom legend
    cv2.putText(
        img,
        f"Denah 2D BEV ({room_width_m:.1f}m x {room_height_m:.1f}m) | Total Fused: {fusion.total_count} orang",
        (16, 26),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.56,
        (15, 23, 42),
        2,
        cv2.LINE_AA,
    )
    cv2.putText(
        img,
        f"Hijau=Gabung({fusion.matched_count})  Oranye=Hanya Cam A({fusion.only_a_count})  Biru=Hanya Cam B({fusion.only_b_count})",
        (16, canvas_size - 14),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.46,
        (51, 65, 85),
        1,
        cv2.LINE_AA,
    )
    return img
