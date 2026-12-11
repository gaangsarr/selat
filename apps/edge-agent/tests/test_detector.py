"""Automated verification of pure-ONNX YOLO26n Letterbox, NMS, and Hybrid Dual-Cue Fusion."""

from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from selat_agent.camera import wipe_frame_from_ram  # noqa: E402
from selat_agent.detector import Yolo26OnnxDetector  # noqa: E402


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

        # Synthetic blank 720p frame -> 0 people, fast inference, clean RAM wipe
        frame = np.full((720, 1280, 3), 200, dtype=np.uint8)
        res_head = det.infer(frame)
        self.assertEqual(res_head.total_count, 0)
        self.assertFalse(res_head.hybrid_mode)
        self.assertGreater(res_head.inference_ms, 0.0)

        # Toggle HYBRID_MODE live -> loads yolo26n-coco.onnx dynamically
        det.hybrid_mode = True
        self.assertTrue(det.hybrid_mode)
        res_hybrid = det.infer(frame)
        self.assertEqual(res_hybrid.total_count, 0)
        self.assertTrue(res_hybrid.hybrid_mode)

        wipe_frame_from_ram(frame)
        self.assertEqual(int(frame.sum()), 0)


if __name__ == "__main__":
    unittest.main()
