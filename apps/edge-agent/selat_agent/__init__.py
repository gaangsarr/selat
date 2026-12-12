"""SELAT Edge Agent Core Package (Pure ONNX Runtime + OpenCV, Zero Image Egress)."""

from __future__ import annotations

import os

# Enforce lightweight CPU thread limits before NumPy / OpenCV / ONNX Runtime initialize
for _env_key, _env_val in (
    ("OMP_NUM_THREADS", "2"),
    ("OPENBLAS_NUM_THREADS", "1"),
    ("MKL_NUM_THREADS", "1"),
    ("NUMEXPR_NUM_THREADS", "1"),
    ("VECLIB_MAXIMUM_THREADS", "1"),
    ("OMP_WAIT_POLICY", "PASSIVE"),
):
    os.environ.setdefault(_env_key, _env_val)

__version__ = "1.1.0"
