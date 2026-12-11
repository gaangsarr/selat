"""Unified CameraSource abstraction for USB/Laptop Webcam, RTSP CCTV, and Video files."""

from __future__ import annotations

import os
import sys
from dataclasses import dataclass

import cv2
import numpy as np


@dataclass(frozen=True)
class LocalCameraInfo:
    index: int
    label: str
    resolution: str


def open_video_capture(source: int | str) -> cv2.VideoCapture:
    """Open webcam (preferring DirectShow on Windows for instant startup) or RTSP/file."""
    if isinstance(source, str) and source.strip().isdigit():
        source = int(source.strip())

    if isinstance(source, int):
        if sys.platform.startswith("win"):
            cap = cv2.VideoCapture(source, cv2.CAP_DSHOW)
            if cap.isOpened():
                cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
                cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
                return cap
        cap = cv2.VideoCapture(source)
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
        return cap

    src_str = str(source).strip()
    if src_str.lower().startswith("rtsp://"):
        os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")
    cap = cv2.VideoCapture(src_str)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    return cap


def capture_single_snapshot(
    source: int | str,
    warmup_frames: int = 4,
) -> np.ndarray:
    """Open source, flush stale/dark warmup frames, grab 1 fresh frame, and release camera."""
    cap = open_video_capture(source)
    if not cap.isOpened():
        raise RuntimeError(
            f"Gagal membuka sumber kamera '{source}'. Pastikan kamera tidak sedang dipakai aplikasi lain."
        )

    try:
        frame: np.ndarray | None = None
        for _ in range(max(1, warmup_frames)):
            ok, grabbed = cap.read()
            if ok and grabbed is not None and grabbed.size > 0:
                frame = grabbed
        if frame is None:
            raise RuntimeError(
                f"Kamera '{source}' terbuka tetapi tidak mengirimkan gambar."
            )
        return frame
    finally:
        cap.release()


def wipe_frame_from_ram(frame: np.ndarray | None) -> None:
    """Zero-fill pixel buffer in place before dereferencing (privacy guarantee)."""
    if frame is not None and isinstance(frame, np.ndarray):
        try:
            frame.fill(0)
        except ValueError:
            pass


def discover_local_webcams(max_index: int = 3) -> list[LocalCameraInfo]:
    """Probe local USB/integrated webcams (indices 0..max_index-1)."""
    found: list[LocalCameraInfo] = []
    for idx in range(max_index):
        cap = open_video_capture(idx)
        if cap.isOpened():
            ok, frame = cap.read()
            if ok and frame is not None and frame.size > 0:
                h, w = frame.shape[:2]
                wipe_frame_from_ram(frame)
                found.append(
                    LocalCameraInfo(
                        index=idx,
                        label=f"Webcam Lokal #{idx}",
                        resolution=f"{w}x{h}",
                    )
                )
            cap.release()
    return found
