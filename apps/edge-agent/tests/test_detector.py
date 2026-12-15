"""Automated verification of pure-ONNX YOLO26n Letterbox, NMS, and Hybrid Dual-Cue Fusion."""

from __future__ import annotations

import os
import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import selat_agent  # noqa: F401, E402  # sets BLAS/OpenMP thread caps before numpy
import numpy as np  # noqa: E402

from selat_agent.camera import wipe_frame_from_ram  # noqa: E402
from selat_agent.detector import (  # noqa: E402
    DetectionResult,
    Yolo26OnnxDetector,
    apply_roi_filter,
    draw_detections,
    fuse_head_and_person,
)


class PureOnnxDetectorTests(unittest.TestCase):
    def setUp(self) -> None:
        models_dir = Path(__file__).resolve().parents[1] / "models"
        self.head_path = models_dir / "yolo26n-head.onnx"
        self.coco_path = models_dir / "yolo26n-coco.onnx"

    def test_models_exist_and_shapes_match_spec(self) -> None:
        self.assertTrue(self.head_path.is_file(), "yolo26n-head.onnx missing")
        self.assertTrue(self.coco_path.is_file(), "yolo26n-coco.onnx missing")

        det = Yolo26OnnxDetector(
            head_model_path=self.head_path,
            coco_model_path=self.coco_path,
            hybrid_mode=False,
        )
        self.assertFalse(det.hybrid_mode)
        self.assertEqual(det.imgsz, 960)

        # Synthetic blank 720p frame -> 0 people, fast inference, clean RAM wipe
        frame = np.full((720, 1280, 3), 200, dtype=np.uint8)
        res_head = det.infer(frame)
        self.assertEqual(res_head.total_count, 0)
        self.assertFalse(res_head.hybrid_mode)
        self.assertGreater(res_head.inference_ms, 0.0)

        # Toggle HYBRID_MODE live -> loads yolo26n-coco.onnx (640) alongside head (960)
        det.hybrid_mode = True
        self.assertTrue(det.hybrid_mode)
        self.assertEqual(det._coco_imgsz, 640)
        res_hybrid = det.infer(frame)
        self.assertEqual(res_hybrid.total_count, 0)
        self.assertTrue(res_hybrid.hybrid_mode)

        wipe_frame_from_ram(frame)
        self.assertEqual(int(frame.sum()), 0)

        # Verify idle CPU after Hybrid ONNX inference has zero busy-spin (< 0.05 CPU-sec over 0.6s rest)
        t_cpu0 = time.process_time()
        time.sleep(0.6)
        idle_cpu_delta = time.process_time() - t_cpu0
        self.assertLess(
            idle_cpu_delta,
            0.05,
            f"ORT threads appear to be busy-spinning while idle: {idle_cpu_delta:.4f}s CPU in 0.6s sleep",
        )

        # Turning off HYBRID_MODE frees the secondary COCO session cleanly
        det.hybrid_mode = False
        self.assertIsNone(det._coco_session)

    def test_include_polygon_roi_filtering_and_draw_overlay(self) -> None:
        # Normalized Include Polygon ROI covering central study area (x: 0.2..0.8, y: 0.3..0.9)
        roi = [[0.2, 0.3], [0.8, 0.3], [0.8, 0.9], [0.2, 0.9]]
        w, h = 1000, 1000

        # Head inside ROI (center 500, 500) vs wall portrait above ROI (center 500, 120)
        head_inside = (460.0, 460.0, 540.0, 540.0, 0.91)
        head_wall_poster = (460.0, 80.0, 540.0, 160.0, 0.85)
        # Body fallback whose upper torso (25% down = y 450) is inside ROI, even though legs extend past y=900
        body_seated_inside = (300.0, 350.0, 420.0, 950.0, 0.80)
        # Body walker in left corridor (x=80) outside ROI
        body_corridor_outside = (40.0, 400.0, 120.0, 850.0, 0.78)

        kh, kb, ih, ib, active = apply_roi_filter(
            [head_inside, head_wall_poster],
            [body_seated_inside, body_corridor_outside],
            roi,
            w,
            h,
        )
        self.assertTrue(active)
        self.assertEqual(kh, [head_inside])
        self.assertEqual(ih, [head_wall_poster])
        self.assertEqual(kb, [body_seated_inside])
        self.assertEqual(ib, [body_corridor_outside])

        res = DetectionResult(
            total_count=len(kh) + len(kb),
            head_boxes=kh,
            fallback_body_boxes=kb,
            chair_suppressed=0,
            hybrid_mode=True,
            inference_ms=42.0,
            ignored_head_boxes=ih,
            ignored_body_boxes=ib,
            roi_active=True,
        )
        canvas = np.full((600, 800, 3), 220, dtype=np.uint8)
        annotated = draw_detections(canvas, res, roi_polygon=roi)
        self.assertEqual(annotated.shape, canvas.shape)
        # Outside ROI pixels (top-left corner 10,10 is HUD, check 5,550 outside ROI) should be dimmed
        self.assertLess(int(annotated[550, 10, 0]), int(canvas[550, 10, 0]))

    def test_chair_and_bag_aware_suppression(self) -> None:
        # 1 real head, 1 empty chair backrest FP, 1 empty handbag FP
        head_xyxy = np.array(
            [
                [100.0, 100.0, 160.0, 160.0],  # real person head
                [310.0, 340.0, 380.0, 410.0],  # empty chair backrest (center y=375 = 50% of chair 300..450)
                [520.0, 220.0, 580.0, 280.0],  # empty handbag on chair
            ],
            dtype=np.float32,
        )
        head_conf = np.array([0.78, 0.41, 0.62], dtype=np.float32)
        person_xyxy = np.array([[80.0, 95.0, 200.0, 320.0]], dtype=np.float32)
        person_conf = np.array([0.82], dtype=np.float32)
        chair_xyxy = np.array([[300.0, 300.0, 390.0, 450.0]], dtype=np.float32)
        chair_conf = np.array([0.70], dtype=np.float32)
        bag_xyxy = np.array([[510.0, 210.0, 590.0, 295.0]], dtype=np.float32)
        bag_conf = np.array([0.35], dtype=np.float32)

        heads, fallback, suppressed = fuse_head_and_person(
            head_xyxy,
            head_conf,
            person_xyxy,
            person_conf,
            chair_xyxy,
            chair_conf,
            bag_xyxy,
            bag_conf,
        )
        self.assertEqual(len(heads), 1)
        self.assertEqual(len(fallback), 0)
        self.assertEqual(suppressed, 2)


if __name__ == "__main__":
    unittest.main()
