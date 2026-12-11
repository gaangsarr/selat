#!/usr/bin/env python3
"""Interactive Webcam + YOLO26n ONNX Live Tester for SELAT (Tahap 2).

Controls inside the OpenCV window:
  [H]       Toggle HYBRID_MODE ON / OFF live (Head-only vs Head + Body + Chair Filter)
  [S]       Send current detected count immediately to SELAT (Portal Mahasiswa updates < 1s!)
  [A]       Toggle Auto-Send every N seconds (default 5s when enabled)
  [Q]/[ESC] Quit and release webcam cleanly
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import cv2

from selat_agent.api_client import SelatEdgeApiClient
from selat_agent.camera import (
    discover_local_webcams,
    open_video_capture,
    wipe_frame_from_ram,
)
from selat_agent.detector import Yolo26OnnxDetector, draw_detections

DEFAULT_FASILKOM_KEY = "selat_fk_fasilkom_demo2026_stackitb"
DEFAULT_STUDY_AREA_ID = "55555555-5555-4555-8555-555555555501"


def parse_args() -> argparse.Namespace:
    base_dir = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser(
        description="Uji live Webcam / RTSP + YOLO26n ONNX untuk SELAT Edge Agent"
    )
    ap.add_argument(
        "--source",
        default="0",
        help="Index webcam (0=bawaan, 1=USB eksternal, dst.) atau URL RTSP CCTV",
    )
    ap.add_argument(
        "--list-cameras",
        action="store_true",
        help="Tampilkan daftar semua index webcam yang terdeteksi lalu keluar",
    )
    ap.add_argument(
        "--hybrid",
        action="store_true",
        default=False,
        help="Aktifkan HYBRID_MODE dari awal (default: False untuk CCTV tinggi, True untuk demo webcam dekat)",
    )
    ap.add_argument(
        "--head-model",
        type=Path,
        default=base_dir / "models" / "yolo26n-head.onnx",
    )
    ap.add_argument(
        "--coco-model",
        type=Path,
        default=base_dir / "models" / "yolo26n-coco.onnx",
    )
    ap.add_argument(
        "--conf-head",
        type=float,
        default=0.25,
    )
    ap.add_argument(
        "--conf-person",
        type=float,
        default=0.45,
    )
    ap.add_argument(
        "--api-url",
        default="http://127.0.0.1:8000",
        help="Alamat FastAPI SELAT (otomatis fallback ke Supabase RPC jika port 8000 mati)",
    )
    ap.add_argument(
        "--api-key",
        default=DEFAULT_FASILKOM_KEY,
        help="Kunci API Fakultas (default: kunci demo Fasilkom UI)",
    )
    ap.add_argument(
        "--room-id",
        default=DEFAULT_STUDY_AREA_ID,
        help="UUID ruang tujuan saat tekan [S] atau Auto-Send (default: Study Area Gedung Baru Fasilkom)",
    )
    ap.add_argument(
        "--auto-send",
        type=int,
        default=0,
        help="Interval kirim otomatis dalam detik (0 = manual lewat tombol [S], misal 5 = kirim tiap 5 detik)",
    )
    return ap.parse_args()


def main() -> None:
    args = parse_args()

    if args.list_cameras:
        print("=== Memindai Kamera Lokal & USB (Index 0..4) ===")
        cams = discover_local_webcams(max_index=5)
        if not cams:
            print("Tidak ada webcam yang terdeteksi.")
        for c in cams:
            print(f"  --source {c.index}  ->  {c.label} ({c.resolution})")
        return

    print("=== Memuat Model ONNX SELAT (Pure CPU ONNX Runtime) ===")
    detector = Yolo26OnnxDetector(
        head_model_path=args.head_model,
        coco_model_path=args.coco_model,
        hybrid_mode=args.hybrid,
        conf_head=args.conf_head,
        conf_person_fallback=args.conf_person,
    )
    api_client = SelatEdgeApiClient(api_base_url=args.api_url)

    print(f"Model utama : {args.head_model.name}")
    print(f"Model COCO  : {args.coco_model.name}")
    print(f"HYBRID_MODE : {'ON (Webcam/Close-up)' if detector.hybrid_mode else 'OFF (CCTV Head-Only)'}")
    current_source: int | str = (
        int(args.source) if str(args.source).strip().isdigit() else args.source
    )
    print(f"Membuka kamera source={current_source} ...")
    print("Tip: Tekan [C] atau angka [0]/[1]/[2] di jendela kamera untuk pindah ke Webcam USB!")

    cap = open_video_capture(current_source)
    if not cap.isOpened():
        raise SystemExit(
            f"[ERROR] Gagal membuka kamera '{current_source}'. Coba --source 1 atau jalankan npm run list:cameras."
        )

    auto_interval = args.auto_send
    last_sent_monotonic = 0.0
    last_send_banner = "Belum dikirim"

    win_name = "SELAT Edge Agent - Uji Webcam YOLO26n ONNX"
    cv2.namedWindow(win_name, cv2.WINDOW_NORMAL)

    try:
        while True:
            ok, frame = cap.read()
            if not ok or frame is None:
                time.sleep(0.05)
                continue

            result = detector.infer(frame)

            now_mono = time.monotonic()
            should_auto_send = (
                auto_interval > 0
                and (now_mono - last_sent_monotonic) >= auto_interval
            )

            auto_tag = f"ON ({auto_interval}s)" if auto_interval > 0 else "OFF"
            subtitle = (
                f"Cam:{current_source} [C/0/1/2] Ganti | [H] Hybrid | [S] Kirim | "
                f"[A] Auto:{auto_tag} | {last_send_banner} | [Q] Keluar"
            )
            preview = draw_detections(frame, result, extra_subtitle=subtitle)
            wipe_frame_from_ram(frame)

            cv2.imshow(win_name, preview)
            wipe_frame_from_ram(preview)

            key = cv2.waitKey(1) & 0xFF
            if key in (27, ord("q"), ord("Q")):
                break

            # Live camera switching: press [0], [1], [2], [3] or [C] to cycle webcams
            next_cam_idx: int | None = None
            if key in (ord("0"), ord("1"), ord("2"), ord("3")):
                next_cam_idx = int(chr(key))
            elif key in (ord("c"), ord("C")) and isinstance(current_source, int):
                next_cam_idx = (current_source + 1) % 3

            if next_cam_idx is not None and next_cam_idx != current_source:
                print(f"[CAMERA] Mencoba pindah ke webcam index {next_cam_idx} ...")
                cap.release()
                new_cap = open_video_capture(next_cam_idx)
                if new_cap.isOpened():
                    ok_test, test_frame = new_cap.read()
                    if ok_test and test_frame is not None:
                        wipe_frame_from_ram(test_frame)
                        cap = new_cap
                        current_source = next_cam_idx
                        print(f"[CAMERA] Aktif di Webcam index {current_source}")
                    else:
                        new_cap.release()
                        print(f"[CAMERA] Index {next_cam_idx} kosong, kembali ke {current_source}")
                        cap = open_video_capture(current_source)
                else:
                    print(f"[CAMERA] Index {next_cam_idx} tidak tersedia, kembali ke {current_source}")
                    cap = open_video_capture(current_source)

            if key in (ord("h"), ord("H")):
                detector.hybrid_mode = not detector.hybrid_mode
                print(
                    f"[TOGGLE] HYBRID_MODE -> {'ON (Head + Body + Chair Filter)' if detector.hybrid_mode else 'OFF (Head-Only)'}"
                )

            if key in (ord("a"), ord("A")):
                auto_interval = 0 if auto_interval > 0 else 5
                print(
                    f"[TOGGLE] Auto-Send -> {'5 detik' if auto_interval > 0 else 'OFF (Manual)'}"
                )

            if key in (ord("s"), ord("S")) or should_auto_send:
                try:
                    resp = api_client.send_occupancy(
                        args.api_key,
                        room_id=args.room_id,
                        occupancy_count=result.total_count,
                    )
                    last_sent_monotonic = now_mono
                    hhmmss = time.strftime("%H:%M:%S")
                    last_send_banner = (
                        f"Terkirim {result.total_count} org @ {hhmmss}"
                    )
                    print(
                        f"[SENT {hhmmss}] {result.total_count} orang -> room={args.room_id} ({resp.get('transport')})"
                    )
                except Exception as exc:
                    last_send_banner = f"Gagal kirim: {exc}"
                    print(f"[SEND ERROR] {exc}")
    finally:
        cap.release()
        cv2.destroyAllWindows()
        print("Kamera ditutup dan buffer gambar dibersihkan dari RAM.")


if __name__ == "__main__":
    main()
