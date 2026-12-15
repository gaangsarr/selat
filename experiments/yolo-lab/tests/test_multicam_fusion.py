"""Automated verification for SELAT YOLO Lab: Homography BEV, Hungarian, ONNX, API & Dataset scripts."""

from __future__ import annotations

import itertools
import json
import sys
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

LAB_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = LAB_ROOT.parents[1]
if str(LAB_ROOT) not in sys.path:
    sys.path.insert(0, str(LAB_ROOT))

from multicam.demo_server import app
from multicam.geometry import (
    compute_homography,
    filter_boxes_by_roi,
    fuse_two_cameras_bev,
    hungarian_min_cost,
    project_points_to_bev,
    render_bev_map,
)
from multicam.onnx_runner import LabOnnxDetector, decode_yolo_onnx
from scripts.audit_dataset import audit_directory
from scripts.prepare_dataset import assign_splits, collect_samples, write_dataset


def _brute_force_min_cost(mat: np.ndarray) -> float:
    n, m = mat.shape
    if n <= m:
        return min(
            sum(float(mat[i, perm[i]]) for i in range(n))
            for perm in itertools.permutations(range(m), n)
        )
    return min(
        sum(float(mat[perm[j], j]) for j in range(m))
        for perm in itertools.permutations(range(n), m)
    )


def _make_box_at(cx: float, cy: float, size: float = 40.0, conf: float = 0.85):
    half = 0.5 * size
    return (cx - half, cy - half, cx + half, cy + half, conf)


class MultiCamAndLabTests(unittest.TestCase):
    def test_hungarian_matches_bruteforce_rectangular(self) -> None:
        rng = np.random.default_rng(123)
        for shape in [(3, 3), (3, 5), (5, 3), (4, 6), (6, 4)]:
            for _ in range(10):
                mat = rng.uniform(0.0, 10.0, size=shape)
                r, c = hungarian_min_cost(mat)
                got = float(mat[r, c].sum())
                expected = _brute_force_min_cost(mat)
                self.assertAlmostEqual(got, expected, places=6)

    def test_homography_full_overlap_zero_double_count(self) -> None:
        room_quad = [(0.0, 0.0), (6.0, 0.0), (6.0, 4.0), (0.0, 4.0)]
        # Camera A: front-left perspective
        cam_a_quad = [(120.0, 160.0), (540.0, 130.0), (610.0, 420.0), (70.0, 410.0)]
        # Camera B: opposite corner perspective
        cam_b_quad = [(560.0, 410.0), (90.0, 420.0), (140.0, 150.0), (520.0, 140.0)]

        H_a, err_a = compute_homography(cam_a_quad, room_quad)
        H_b, err_b = compute_homography(cam_b_quad, room_quad)
        self.assertLess(err_a, 1e-4)
        self.assertLess(err_b, 1e-4)

        H_a_inv = np.linalg.inv(H_a)
        H_b_inv = np.linalg.inv(H_b)

        # 5 seated people in 6m x 4m room
        gt_bev = np.array([[1.0, 1.0], [3.0, 1.2], [5.0, 1.0], [2.0, 3.0], [4.5, 2.8]])
        pts_a = project_points_to_bev([tuple(p) for p in gt_bev], H_a_inv)
        pts_b = project_points_to_bev([tuple(p) for p in gt_bev], H_b_inv)

        # Add slight real-world pixel jitter (+- 3 px)
        boxes_a = [_make_box_at(float(p[0]) + 2.0, float(p[1]) - 1.5, conf=0.88) for p in pts_a]
        boxes_b = [_make_box_at(float(p[0]) - 2.0, float(p[1]) + 1.5, conf=0.82) for p in pts_b]

        fusion = fuse_two_cameras_bev(boxes_a, boxes_b, H_a, H_b, merge_radius_m=0.65)
        self.assertEqual(fusion.total_count, 5)
        self.assertEqual(fusion.matched_count, 5)
        self.assertEqual(fusion.only_a_count, 0)
        self.assertEqual(fusion.only_b_count, 0)

        bev_img = render_bev_map(fusion, 6.0, 4.0)
        self.assertEqual(bev_img.shape[:2], (560, 560))

    def test_homography_occlusion_and_back_of_head_complement(self) -> None:
        room_quad = [(0.0, 0.0), (6.0, 0.0), (6.0, 4.0), (0.0, 4.0)]
        cam_a_quad = [(100.0, 100.0), (700.0, 100.0), (700.0, 500.0), (100.0, 500.0)]
        cam_b_quad = [(700.0, 500.0), (100.0, 500.0), (100.0, 100.0), (700.0, 100.0)]
        H_a, _ = compute_homography(cam_a_quad, room_quad)
        H_b, _ = compute_homography(cam_b_quad, room_quad)
        inv_a, inv_b = np.linalg.inv(H_a), np.linalg.inv(H_b)

        shared = [(1.0, 1.0), (3.0, 2.0), (5.0, 3.0)]
        only_in_a = [(1.2, 3.2), (2.5, 0.8)]
        only_in_b = [(4.8, 0.9), (3.6, 3.4)]

        pts_a = project_points_to_bev(shared + only_in_a, inv_a)
        pts_b = project_points_to_bev(shared + only_in_b, inv_b)

        boxes_a = [_make_box_at(float(p[0]), float(p[1])) for p in pts_a]
        boxes_b = [_make_box_at(float(p[0]), float(p[1])) for p in pts_b]

        fusion = fuse_two_cameras_bev(boxes_a, boxes_b, H_a, H_b, merge_radius_m=0.60)
        self.assertEqual(fusion.matched_count, 3)
        self.assertEqual(fusion.only_a_count, 2)
        self.assertEqual(fusion.only_b_count, 2)
        self.assertEqual(fusion.total_count, 7)

    def test_polygon_roi_filters_corridor_walkers(self) -> None:
        roi = [(100.0, 100.0), (500.0, 100.0), (500.0, 400.0), (100.0, 400.0)]
        inside_box = _make_box_at(250.0, 250.0)
        corridor_box = _make_box_at(40.0, 250.0)
        kept = filter_boxes_by_roi([inside_box, corridor_box], roi)
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0], inside_box)

    def test_decode_supports_end2end_and_raw_onnx(self) -> None:
        # Synthetic YOLO26 end-to-end output [1, 300, 6]
        e2e = np.zeros((1, 300, 6), dtype=np.float32)
        e2e[0, 0] = [100.0, 120.0, 180.0, 200.0, 0.85, 0.0]
        e2e[0, 1] = [102.0, 122.0, 182.0, 202.0, 0.40, 0.0]  # duplicate suppressed by NMS
        xyxy, sc, cls_ids = decode_yolo_onnx(
            e2e, orig_w=640, orig_h=640, gain=1.0, pad_x=0, pad_y=0, conf_thres=0.25, iou_thres=0.50, target_classes=[0]
        )
        self.assertEqual(len(xyxy), 1)
        self.assertAlmostEqual(float(sc[0]), 0.85, places=4)
        self.assertEqual(int(cls_ids[0]), 0)

    def test_baseline_onnx_and_sandbox_api_end_to_end(self) -> None:
        baseline = REPO_ROOT / "apps" / "edge-agent" / "models" / "yolo26n-head.onnx"
        self.assertTrue(baseline.is_file(), "Baseline production model missing")

        det = LabOnnxDetector(baseline)
        self.assertIn(det.imgsz, (640, 960))
        blank = np.full((480, 640, 3), 210, dtype=np.uint8)
        res = det.infer(blank)
        self.assertEqual(res.total_count, 0)
        det.close()

        client = TestClient(app)
        self.assertEqual(client.get("/").status_code, 200)
        models_resp = client.get("/api/models")
        self.assertEqual(models_resp.status_code, 200)
        self.assertTrue(any(m["id"] == "B0_baseline" for m in models_resp.json()["models"]))

        with tempfile.TemporaryDirectory() as tmp:
            pa = Path(tmp) / "cam_a.jpg"
            pb = Path(tmp) / "cam_b.jpg"
            cv2.imwrite(str(pa), blank)
            cv2.imwrite(str(pb), blank)

            run_resp = client.post(
                "/api/run-frame",
                json={
                    "source_a": str(pa),
                    "source_b": str(pb),
                    "model_id": "B0_baseline",
                    "conf": 0.25,
                    "iou": 0.50,
                },
            )
            self.assertEqual(run_resp.status_code, 200, run_resp.text)
            body = run_resp.json()
            self.assertTrue(body["ok"])
            self.assertEqual(body["total_count"], 0)
            self.assertTrue(body["bev_url"].startswith("data:image/jpeg;base64,"))

    def test_colab_notebook_is_valid_json(self) -> None:
        nb_path = LAB_ROOT / "colab" / "SELAT_YOLO26_FineTune_Eval.ipynb"
        self.assertTrue(nb_path.is_file())
        nb = json.loads(nb_path.read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(nb["cells"]), 6)
        self.assertEqual(nb["metadata"]["accelerator"], "GPU")

    def test_dataset_audit_and_prepare_pipeline(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "raw_ds"
            (raw / "images").mkdir(parents=True)
            (raw / "labels").mkdir(parents=True)
            img = np.full((320, 320, 3), 120, dtype=np.uint8)
            for i in range(6):
                # Make each image uniquely hashable
                im_i = img.copy()
                im_i[0, 0, 0] = i * 20
                cv2.imwrite(str(raw / "images" / f"s{i}.jpg"), im_i)
                if i < 5:
                    (raw / "labels" / f"s{i}.txt").write_text("0 0.5 0.5 0.1 0.1\n", encoding="utf-8")
                else:
                    # Hard negative empty label
                    (raw / "labels" / f"s{i}.txt").write_text("", encoding="utf-8")

            report = audit_directory(raw)
            self.assertEqual(report["total_images"], 6)
            self.assertEqual(report["labeled_with_boxes"], 5)
            self.assertEqual(report["hard_negative_empty_txt"], 1)

            records, skipped_unlbl, skipped_dup = collect_samples([raw], [])
            self.assertEqual(len(records), 6)
            self.assertEqual(skipped_unlbl, 0)
            self.assertEqual(skipped_dup, 0)

            out_dir = Path(tmp) / "prepared"
            zip_out = Path(tmp) / "prepared.zip"
            splits = assign_splits(records, val_ratio=0.2, test_ratio=0.0, seed=7)
            write_dataset(splits, out_dir, zip_out=zip_out)
            self.assertTrue((out_dir / "data.yaml").is_file())
            self.assertTrue(zip_out.is_file())


if __name__ == "__main__":
    unittest.main()
