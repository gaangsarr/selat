#!/usr/bin/env python3
"""Windows Standalone App & System Tray Launcher for SELAT Edge Agent."""

from __future__ import annotations

import argparse
import os

# Must run before importing Pillow / NumPy / OpenCV / ONNX Runtime so C++ thread pools stay tiny
for _env_key, _env_val in (
    ("OMP_NUM_THREADS", "2"),
    ("OPENBLAS_NUM_THREADS", "1"),
    ("MKL_NUM_THREADS", "1"),
    ("NUMEXPR_NUM_THREADS", "1"),
    ("VECLIB_MAXIMUM_THREADS", "1"),
    ("OMP_WAIT_POLICY", "PASSIVE"),
):
    os.environ.setdefault(_env_key, _env_val)

import shutil
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

from PIL import Image, ImageDraw
import uvicorn

from selat_agent.config import (
    LOCAL_UI_HOST,
    LOCAL_UI_PORT,
    get_config_file_path,
)
from selat_agent.server import create_local_agent_app
from selat_agent.worker import EdgeAgentSupervisor


def _ensure_noconsole_streams() -> None:
    """Prevent NoneType stdout/stderr errors when packaged with PyInstaller --noconsole."""
    if sys.stdout is not None and sys.stderr is not None:
        return
    log_dir = get_config_file_path().parent
    log_dir.mkdir(parents=True, exist_ok=True)
    log_file = open(log_dir / "agent.log", "a", encoding="utf-8", buffering=1)
    if sys.stdout is None:
        sys.stdout = log_file
    if sys.stderr is None:
        sys.stderr = log_file


def build_selat_tray_image(size: int = 64) -> Image.Image:
    """Render crisp SELAT emblem icon for Windows System Tray & .ico packaging."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = max(2, size // 16)
    draw.rounded_rectangle(
        (pad, pad, size - pad, size - pad),
        radius=size // 4,
        fill=(235, 246, 253, 255),
        outline=(12, 123, 184, 255),
        width=max(2, size // 22),
    )

    # Outer four-color SELAT arcs / petals
    c = size // 2
    r_outer = int(size * 0.31)
    draw.pieslice(
        (c - r_outer, c - r_outer, c + r_outer, c + r_outer),
        start=200,
        end=330,
        fill=(52, 168, 85, 255),
    )
    draw.pieslice(
        (c - r_outer, c - r_outer, c + r_outer, c + r_outer),
        start=340,
        end=110,
        fill=(64, 135, 243, 255),
    )
    draw.pieslice(
        (c - r_outer, c - r_outer, c + r_outer, c + r_outer),
        start=120,
        end=195,
        fill=(236, 66, 53, 255),
    )

    # Center camera lens eye
    r_navy = int(size * 0.17)
    r_white = int(size * 0.11)
    r_pupil = int(size * 0.06)
    draw.ellipse(
        (c - r_navy, c - r_navy, c + r_navy, c + r_navy),
        fill=(30, 43, 79, 255),
    )
    draw.ellipse(
        (c - r_white, c - r_white, c + r_white, c + r_white),
        fill=(255, 255, 255, 255),
    )
    draw.ellipse(
        (c - r_pupil, c - r_pupil, c + r_pupil, c + r_pupil),
        fill=(30, 43, 79, 255),
    )

    # Gold sparkle accent
    sx, sy = int(size * 0.30), int(size * 0.27)
    sr = max(2, size // 16)
    draw.ellipse(
        (sx - sr, sy - sr, sx + sr, sy + sr), fill=(249, 172, 0, 255)
    )
    return img


def is_port_already_listening(host: str, port: int) -> bool:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.35)
    try:
        return s.connect_ex((host, port)) == 0
    except OSError:
        return False
    finally:
        s.close()


def open_standalone_app_window(url: str) -> None:
    """Open local panel in frameless Windows App Mode (Edge/Chrome --app) without browser bar."""
    if sys.platform.startswith("win"):
        candidates = [
            shutil.which("msedge"),
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            shutil.which("chrome"),
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        ]
        for exe in candidates:
            if exe and Path(exe).is_file():
                try:
                    creation_flags = (
                        getattr(subprocess, "CREATE_NO_WINDOW", 0) | 0x00000020
                    )
                    subprocess.Popen(
                        [
                            exe,
                            f"--app={url}",
                            "--window-size=1240,840",
                            "--disable-extensions",
                        ],
                        creationflags=creation_flags,
                    )
                    return
                except OSError:
                    continue

    webbrowser.open(url)


def set_below_normal_process_priority() -> bool:
    """Lower daemon priority to BELOW_NORMAL_PRIORITY_CLASS (0x4000) on 64-bit Windows."""
    if not sys.platform.startswith("win"):
        return False
    try:
        import ctypes

        below_normal_flag = 0x00004000
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.GetCurrentProcess.argtypes = []
        k32.GetCurrentProcess.restype = ctypes.c_void_p
        k32.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        k32.SetPriorityClass.restype = ctypes.c_int

        handle = k32.GetCurrentProcess()
        return bool(k32.SetPriorityClass(handle, below_normal_flag))
    except Exception:
        return False


def main() -> None:
    _ensure_noconsole_streams()

    ap = argparse.ArgumentParser(description="Selat Edge Agent Windows Launcher")
    ap.add_argument("--host", default=LOCAL_UI_HOST)
    ap.add_argument("--port", type=int, default=LOCAL_UI_PORT)
    ap.add_argument(
        "--no-open",
        action="store_true",
        help="Jangan buka jendela UI otomatis saat mulai",
    )
    ap.add_argument(
        "--no-tray",
        action="store_true",
        help="Jalankan tanpa ikon System Tray (mode konsol / server)",
    )
    ap.add_argument(
        "--generate-ico",
        type=Path,
        default=None,
        help="Simpan file .ico aplikasi lalu keluar",
    )
    args = ap.parse_args()

    if args.generate_ico:
        icon_img = build_selat_tray_image(256)
        args.generate_ico.parent.mkdir(parents=True, exist_ok=True)
        icon_img.save(
            args.generate_ico,
            format="ICO",
            sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)],
        )
        return

    panel_url = f"http://{args.host}:{args.port}"

    # Single-instance guard: if already running in System Tray, just reopen the UI window!
    if is_port_already_listening(args.host, args.port):
        if not args.no_open:
            open_standalone_app_window(panel_url)
        return

    set_below_normal_process_priority()

    supervisor = EdgeAgentSupervisor()
    fastapi_app = create_local_agent_app(supervisor)

    uv_config = uvicorn.Config(
        fastapi_app,
        host=args.host,
        port=args.port,
        log_level="warning",
        log_config=None,
    )
    uv_server = uvicorn.Server(uv_config)

    server_thread = threading.Thread(
        target=uv_server.run,
        name="SelatLocalPanelServer",
        daemon=True,
    )
    server_thread.start()

    # Wait briefly until 127.0.0.1:8765 is ready before opening window
    for _ in range(30):
        if is_port_already_listening(args.host, args.port):
            break
        time.sleep(0.1)

    if not args.no_open:
        open_standalone_app_window(panel_url)

    if args.no_tray:
        try:
            while server_thread.is_alive():
                time.sleep(0.5)
        except KeyboardInterrupt:
            pass
        finally:
            supervisor.shutdown()
            uv_server.should_exit = True
        return

    import pystray

    def on_open_panel(_icon: pystray.Icon, _item: pystray.MenuItem) -> None:
        open_standalone_app_window(panel_url)

    def on_toggle_pause(_icon: pystray.Icon, _item: pystray.MenuItem) -> None:
        supervisor.toggle_global_paused()

    def on_quit(icon: pystray.Icon, _item: pystray.MenuItem) -> None:
        supervisor.shutdown()
        uv_server.should_exit = True
        icon.stop()

    menu = pystray.Menu(
        pystray.MenuItem(
            "Buka Panel Selat Edge Agent", on_open_panel, default=True
        ),
        pystray.MenuItem(
            "Jeda / Lanjutkan Semua Kamera", on_toggle_pause
        ),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("Keluar dari Selat Edge Agent", on_quit),
    )

    tray_icon = pystray.Icon(
        "SelatEdgeAgent",
        build_selat_tray_image(64),
        "Selat Edge Agent - Pemantau Ruang Kampus",
        menu,
    )
    tray_icon.run()


if __name__ == "__main__":
    main()
