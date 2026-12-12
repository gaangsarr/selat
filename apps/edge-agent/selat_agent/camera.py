"""Universal Camera Discovery & Capture Engine for SELAT Edge Agent.

Supports:
  1. Built-in Laptop Webcams, External USB UVC Webcams, Capture Cards, & Virtual Cameras
     (OBS Virtual Camera, DroidCam, Iriun, EShare) with exact Windows DirectShow names
     and multi-backend fallback (CAP_DSHOW -> CAP_MSMF -> CAP_ANY).
  2. All Wi-Fi / LAN / NVR / IP CCTV Cameras:
     - Automatic ONVIF UDP WS-Discovery + parallel /24 subnet port scan (554, 2020, 8554, 8080, 81).
     - Brand URL presets (TP-Link Tapo, Hikvision, Dahua/Imou, Ezviz/Bardi, HTTP MJPEG/HLS, Custom RTSP).
  3. Local video files (.mp4 / .avi) for offline testing.
"""

from __future__ import annotations

import concurrent.futures
import ipaddress
import os
import re
import socket
import sys
import threading
import uuid
from dataclasses import asdict, dataclass
from typing import Any
from urllib.parse import quote, urlsplit, urlunsplit

import cv2
import numpy as np

try:
    cv2.setNumThreads(1)
except Exception:
    pass

_WORKING_LOCAL_BACKEND: dict[int, int] = {}
_DSHOW_NAME_CACHE: dict[int, str] = {}
_SOURCE_LOCKS_GUARD = threading.Lock()
_SOURCE_LOCKS: dict[str, threading.Lock] = {}


def normalize_camera_source_key(source: int | str) -> str:
    s = str(source).strip()
    if s.lower().startswith("dshow:"):
        s = s.split(":", 1)[1].strip()
    return s


def get_camera_source_lock(source: int | str) -> threading.Lock:
    key = normalize_camera_source_key(source)
    with _SOURCE_LOCKS_GUARD:
        lock = _SOURCE_LOCKS.get(key)
        if lock is None:
            lock = threading.Lock()
            _SOURCE_LOCKS[key] = lock
        return lock

VIRTUAL_CAMERA_KEYWORDS = (
    "obs",
    "virtual",
    "droidcam",
    "iriun",
    "eshare",
    "epoccam",
    "ndi",
    "snap camera",
    "manycam",
    "xsplit",
    "camo",
)


@dataclass(frozen=True)
class DiscoveredCamera:
    id: str
    source: str
    label: str
    kind: str  # local | virtual | network
    detail: str
    requires_credentials: bool = False
    suggested_preset: str = "tapo"
    host: str = ""
    open_ports: tuple[int, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["open_ports"] = list(self.open_ports)
        return d


@dataclass(frozen=True)
class LocalCameraInfo:
    index: int
    label: str
    resolution: str


CCTV_BRAND_PRESETS: list[dict[str, str]] = [
    {
        "id": "tapo_sub",
        "name": "TP-Link Tapo Wi-Fi (C200 / C200C / C210 / C310 - Hemat CPU 360p)",
        "template": "rtsp://{auth}{host}:554/stream2",
    },
    {
        "id": "tapo_hd",
        "name": "TP-Link Tapo Wi-Fi (HD 1080p - /stream1)",
        "template": "rtsp://{auth}{host}:554/stream1",
    },
    {
        "id": "hikvision_sub",
        "name": "Hikvision / HiLook IP Cam & NVR (Sub-Stream Ch {channel})",
        "template": "rtsp://{auth}{host}:554/Streaming/Channels/{channel}02",
    },
    {
        "id": "hikvision_main",
        "name": "Hikvision / HiLook IP Cam & NVR (Main Stream Ch {channel})",
        "template": "rtsp://{auth}{host}:554/Streaming/Channels/{channel}01",
    },
    {
        "id": "dahua_sub",
        "name": "Dahua / Imou Wi-Fi & NVR (Sub-Stream Ch {channel})",
        "template": "rtsp://{auth}{host}:554/cam/realmonitor?channel={channel}&subtype=1",
    },
    {
        "id": "ezviz_generic",
        "name": "Ezviz / Bardi / Generic ONVIF RTSP (/h264/ch1/main/av_stream)",
        "template": "rtsp://{auth}{host}:554/h264/ch{channel}/main/av_stream",
    },
    {
        "id": "rtsp_live",
        "name": "Xiaomi / Yi / RTSP Umum (/live/ch00_0)",
        "template": "rtsp://{auth}{host}:554/live/ch00_0",
    },
    {
        "id": "http_ipwebcam",
        "name": "Kamera Wi-Fi HTTP / Aplikasi IP Webcam HP (Port 8080)",
        "template": "http://{auth}{host}:8080/video",
    },
    {
        "id": "esp32_mjpeg",
        "name": "ESP32-CAM / HTTP MJPEG Stream (Port 81)",
        "template": "http://{host}:81/stream",
    },
]


def build_cctv_url(
    *,
    preset_id: str,
    host: str,
    username: str = "",
    password: str = "",
    channel: int = 1,
) -> str:
    clean_host = host.strip()
    if not clean_host:
        raise ValueError("Alamat IP atau hostname kamera belum diisi.")

    auth = ""
    if username.strip():
        u = quote(username.strip(), safe="")
        p = quote(password, safe="")
        auth = f"{u}:{p}@" if password else f"{u}@"

    preset = next(
        (p for p in CCTV_BRAND_PRESETS if p["id"] == preset_id),
        CCTV_BRAND_PRESETS[0],
    )
    return preset["template"].format(
        auth=auth,
        host=clean_host,
        channel=max(1, int(channel)),
    )


def mask_camera_source(source: int | str) -> str:
    """Mask password inside RTSP/HTTP URLs before displaying in UI or logs."""
    text = str(source).strip()
    if text.isdigit():
        return f"Index Kamera #{text}"
    if "://" not in text:
        return text

    try:
        parts = urlsplit(text)
        if parts.password:
            user = parts.username or "user"
            host_port = parts.hostname or ""
            if parts.port:
                host_port = f"{host_port}:{parts.port}"
            netloc = f"{user}:••••@{host_port}"
            return urlunsplit(
                (parts.scheme, netloc, parts.path, parts.query, parts.fragment)
            )
    except Exception:
        return re.sub(r"(://[^:/@]+:)([^@]+)(@)", r"\1••••\3", text)
    return text


def enumerate_windows_dshow_devices() -> list[tuple[int, str]]:
    """Return exact DirectShow video input list [(index, friendly_name), ...] on Windows."""
    if not sys.platform.startswith("win"):
        return []

    try:
        import ctypes
        from ctypes import (
            POINTER,
            Structure,
            byref,
            c_long,
            c_ulong,
            c_ushort,
            c_void_p,
            c_wchar_p,
        )

        class GUID(Structure):
            _fields_ = [
                ("Data1", c_ulong),
                ("Data2", c_ushort),
                ("Data3", c_ushort),
                ("Data4", ctypes.c_ubyte * 8),
            ]

        def make_guid(
            d1: int, d2: int, d3: int, d4: list[int]
        ) -> GUID:
            return GUID(d1, d2, d3, (ctypes.c_ubyte * 8)(*d4))

        class VARIANT(Structure):
            _fields_ = [
                ("vt", c_ushort),
                ("r1", c_ushort),
                ("r2", c_ushort),
                ("r3", c_ushort),
                ("val", c_void_p),
                ("pad", c_void_p),
            ]

        clsid_sys_enum = make_guid(
            0x62BE5D10, 0x60EB, 0x11D0, [0xBD, 0x3B, 0x00, 0xA0, 0xC9, 0x11, 0xCE, 0x86]
        )
        iid_create_enum = make_guid(
            0x29840822, 0x5B84, 0x11D0, [0xBD, 0x3B, 0x00, 0xA0, 0xC9, 0x11, 0xCE, 0x86]
        )
        clsid_video_input = make_guid(
            0x860BB310, 0x5D01, 0x11D0, [0xBD, 0x3B, 0x00, 0xA0, 0xC9, 0x11, 0xCE, 0x86]
        )
        iid_prop_bag = make_guid(
            0x55272A00, 0x42CB, 0x11CE, [0x81, 0x35, 0x00, 0xAA, 0x00, 0x4B, 0xB8, 0x51]
        )

        ole32 = ctypes.windll.ole32
        oleaut32 = ctypes.windll.oleaut32
        ole32.CoInitializeEx(None, 0)

        def vcall(obj: c_void_p, vidx: int, restype: Any, *argtypes: Any) -> Any:
            vtbl = ctypes.cast(obj, POINTER(POINTER(c_void_p)))[0]
            return ctypes.WINFUNCTYPE(restype, c_void_p, *argtypes)(vtbl[vidx])

        results: list[tuple[int, str]] = []
        dev_enum = c_void_p()
        hr = ole32.CoCreateInstance(
            byref(clsid_sys_enum),
            None,
            1,
            byref(iid_create_enum),
            byref(dev_enum),
        )
        if hr != 0 or not dev_enum:
            return []

        try:
            enum_moniker = c_void_p()
            hr_e = vcall(
                dev_enum,
                3,
                c_long,
                POINTER(GUID),
                POINTER(c_void_p),
                c_ulong,
            )(dev_enum, byref(clsid_video_input), byref(enum_moniker), 0)
            if hr_e != 0 or not enum_moniker:
                return []

            try:
                moniker = c_void_p()
                fetched = c_ulong()
                idx = 0
                next_fn = vcall(
                    enum_moniker,
                    3,
                    c_long,
                    c_ulong,
                    POINTER(c_void_p),
                    POINTER(c_ulong),
                )
                while (
                    next_fn(enum_moniker, 1, byref(moniker), byref(fetched)) == 0
                    and fetched.value == 1
                ):
                    name = f"Kamera Lokal #{idx}"
                    prop_bag = c_void_p()
                    hr_b = vcall(
                        moniker,
                        9,
                        c_long,
                        c_void_p,
                        c_void_p,
                        POINTER(GUID),
                        POINTER(c_void_p),
                    )(
                        moniker,
                        None,
                        None,
                        byref(iid_prop_bag),
                        byref(prop_bag),
                    )
                    if hr_b == 0 and prop_bag:
                        var = VARIANT()
                        var.vt = 0
                        read_fn = vcall(
                            prop_bag,
                            3,
                            c_long,
                            c_wchar_p,
                            POINTER(VARIANT),
                            c_void_p,
                        )
                        if (
                            read_fn(prop_bag, "FriendlyName", byref(var), None)
                            == 0
                            and var.val
                        ):
                            name = ctypes.wstring_at(var.val).strip() or name
                            oleaut32.VariantClear(byref(var))
                        vcall(prop_bag, 2, c_ulong)(prop_bag)
                    vcall(moniker, 2, c_ulong)(moniker)
                    results.append((idx, name))
                    idx += 1
            finally:
                vcall(enum_moniker, 2, c_ulong)(enum_moniker)
        finally:
            vcall(dev_enum, 2, c_ulong)(dev_enum)

        for idx_item, name_item in results:
            _DSHOW_NAME_CACHE[idx_item] = name_item
        return results
    except Exception:
        return []


def get_dshow_device_name(index: int) -> str:
    if index in _DSHOW_NAME_CACHE:
        return _DSHOW_NAME_CACHE[index]
    for idx_item, name_item in enumerate_windows_dshow_devices():
        _DSHOW_NAME_CACHE[idx_item] = name_item
    return _DSHOW_NAME_CACHE.get(index, "")


def _classify_camera_name(name: str) -> str:
    lowered = name.lower()
    if any(k in lowered for k in VIRTUAL_CAMERA_KEYWORDS):
        return "virtual"
    return "local"


def _friendly_camera_error_message(source: int | str, raw_exc: Exception | None = None) -> str:
    key = normalize_camera_source_key(source)
    if key.isdigit():
        idx = int(key)
        dev_name = get_dshow_device_name(idx)
        if dev_name and _classify_camera_name(dev_name) == "virtual":
            return (
                f"{dev_name} (Index #{idx}) sedang tidak mengirim video atau dihentikan. "
                f"Pastikan aplikasi {dev_name.split()[0]} terbuka dan tombol 'Start Virtual Camera' sedang aktif."
            )
        label = f"{dev_name} (Index #{idx})" if dev_name else f"Index Kamera #{idx}"
        return (
            f"{label} tidak dapat diakses. Kemungkinan kamera sedang dikunci aplikasi lain "
            f"(seperti Google Meet / Zoom / browser) atau kabel USB terlepas."
        )
    masked = mask_camera_source(source)
    if raw_exc and "Unknown C++ exception" not in str(raw_exc):
        return f"Kamera ({masked}) gagal diakses: {raw_exc}"
    return f"Kamera ({masked}) tidak merespons. Periksa koneksi kamera atau URL stream RTSP."


def _safe_release_capture(cap: cv2.VideoCapture | None) -> None:
    if cap is not None:
        try:
            cap.release()
        except Exception:
            pass


def open_video_capture(source: int | str) -> cv2.VideoCapture:
    """Open local webcam, OBS virtual cam (safe DSHOW-only for virtual filters), RTSP/HTTP CCTV, or video file."""
    if isinstance(source, str):
        cleaned = source.strip()
        if cleaned.lower().startswith("dshow:"):
            cleaned = cleaned.split(":", 1)[1].strip()
        if cleaned.isdigit():
            source = int(cleaned)

    if isinstance(source, int):
        dev_name = get_dshow_device_name(source) if sys.platform.startswith("win") else ""
        is_virtual = bool(dev_name and _classify_camera_name(dev_name) == "virtual")

        if sys.platform.startswith("win"):
            if is_virtual:
                # Virtual DirectShow filters (OBS Virtual Camera, DroidCam, EShare) MUST NOT fall back to CAP_MSMF
                # (MediaFoundation throws uncaught C++ exceptions on virtual DirectShow pins)
                backends = [cv2.CAP_DSHOW]
            else:
                cached = _WORKING_LOCAL_BACKEND.get(source)
                default_order = [cv2.CAP_DSHOW, cv2.CAP_MSMF, cv2.CAP_ANY]
                backends = (
                    [cached] + [b for b in default_order if b != cached]
                    if cached is not None
                    else default_order
                )
        else:
            backends = [cv2.CAP_ANY]

        for backend in backends:
            cap: cv2.VideoCapture | None = None
            try:
                cap = (
                    cv2.VideoCapture(source, backend)
                    if backend != cv2.CAP_ANY
                    else cv2.VideoCapture(source)
                )
                if cap is not None and cap.isOpened():
                    if not is_virtual:
                        # Only negotiate 640x480 on physical hardware cameras; virtual cameras use fixed shared-memory canvas
                        try:
                            cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
                            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
                        except Exception:
                            pass
                    ok, sample = cap.read()
                    if ok and sample is not None and sample.size > 0:
                        wipe_frame_from_ram(sample)
                        if not is_virtual:
                            _WORKING_LOCAL_BACKEND[source] = backend
                        return cap
            except Exception:
                _WORKING_LOCAL_BACKEND.pop(source, None)
            _safe_release_capture(cap)

        raise RuntimeError(_friendly_camera_error_message(source))

    src_str = str(source).strip()
    if src_str.lower().startswith("rtsp://"):
        os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = (
            "rtsp_transport;tcp|stimeout;5000000|fflags;nobuffer"
        )
    try:
        cap = cv2.VideoCapture(src_str, cv2.CAP_FFMPEG)
        if not cap.isOpened():
            _safe_release_capture(cap)
            cap = cv2.VideoCapture(src_str)
        try:
            cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        except Exception:
            pass
        return cap
    except Exception as exc:
        raise RuntimeError(_friendly_camera_error_message(src_str, exc)) from exc


def capture_single_snapshot(
    source: int | str,
    warmup_frames: int = 2,
) -> np.ndarray:
    """Open camera/stream under per-source mutex, grab 1 fresh BGR frame, and close cleanly."""
    src_lock = get_camera_source_lock(source)
    with src_lock:
        cap: cv2.VideoCapture | None = None
        try:
            cap = open_video_capture(source)
            if not cap.isOpened():
                raise RuntimeError(_friendly_camera_error_message(source))

            frame: np.ndarray | None = None
            is_local = isinstance(source, int) or normalize_camera_source_key(source).isdigit()
            attempts = warmup_frames if is_local else 2
            for _ in range(max(1, attempts)):
                ok, grabbed = cap.read()
                if ok and grabbed is not None and grabbed.size > 0:
                    if frame is not None and frame is not grabbed:
                        wipe_frame_from_ram(frame)
                    frame = grabbed
            if frame is None:
                raise RuntimeError(_friendly_camera_error_message(source))
            return frame
        except RuntimeError:
            raise
        except Exception as exc:
            key = normalize_camera_source_key(source)
            if key.isdigit():
                _WORKING_LOCAL_BACKEND.pop(int(key), None)
            raise RuntimeError(_friendly_camera_error_message(source, exc)) from exc
        finally:
            _safe_release_capture(cap)


def wipe_frame_from_ram(frame: np.ndarray | None) -> None:
    """Zero-fill pixel buffer in place before dereferencing (zero image retention)."""
    if frame is not None and isinstance(frame, np.ndarray):
        try:
            frame.fill(0)
        except ValueError:
            pass


def discover_local_and_virtual_cameras(
    probe_unlisted_up_to: int = 4,
) -> list[DiscoveredCamera]:
    """List ALL Windows DirectShow hardware + virtual cameras (Laptop, USB, OBS, DroidCam)."""
    dshow_list = enumerate_windows_dshow_devices()
    cameras: list[DiscoveredCamera] = []
    seen_indices: set[int] = set()

    for idx, friendly_name in dshow_list:
        seen_indices.add(idx)
        kind = _classify_camera_name(friendly_name)
        detail = (
            f"Kamera Virtual DirectShow (Index #{idx})"
            if kind == "virtual"
            else f"Kamera Lokal / USB (Index #{idx})"
        )
        cameras.append(
            DiscoveredCamera(
                id=f"local-{idx}",
                source=str(idx),
                label=friendly_name,
                kind=kind,
                detail=detail,
                requires_credentials=False,
            )
        )

    # Fallback index probe only if DirectShow COM enumeration was unavailable (e.g. non-Windows)
    if not dshow_list:
        for idx in range(min(6, probe_unlisted_up_to)):
            cap = cv2.VideoCapture(idx)
            if cap.isOpened():
                ok, frame = cap.read()
                if ok and frame is not None and frame.size > 0:
                    h, w = frame.shape[:2]
                    wipe_frame_from_ram(frame)
                    cameras.append(
                        DiscoveredCamera(
                            id=f"local-{idx}",
                            source=str(idx),
                            label=f"Webcam / Kamera Perangkat #{idx}",
                            kind="local",
                            detail=f"Resolusi {w}x{h} (Index #{idx})",
                        )
                    )
                cap.release()

    return cameras


def discover_local_webcams(max_index: int = 5) -> list[LocalCameraInfo]:
    """Backward-compatible helper for CLI test_webcam.py --list-cameras."""
    cams = discover_local_and_virtual_cameras(probe_unlisted_up_to=max_index)
    return [
        LocalCameraInfo(
            index=int(c.source),
            label=c.label,
            resolution=c.detail,
        )
        for c in cams
        if c.source.isdigit()
    ]


def _get_active_private_ipv4_addresses() -> list[str]:
    ips: set[str] = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.2)
        s.connect(("8.8.8.8", 80))
        primary_ip = s.getsockname()[0]
        s.close()
        if not primary_ip.startswith("127."):
            ips.add(primary_ip)
    except OSError:
        pass

    try:
        _, _, host_ips = socket.gethostbyname_ex(socket.gethostname())
        for ip in host_ips:
            if (
                ip
                and not ip.startswith("127.")
                and not ip.startswith("169.254.")
            ):
                addr = ipaddress.ip_address(ip)
                if addr.is_private:
                    ips.add(ip)
    except OSError:
        pass

    return sorted(ips)[:2]


def _onvif_ws_discovery(timeout_sec: float = 0.8) -> dict[str, str]:
    """Send UDP WS-Discovery probe for ONVIF NetworkVideoTransmitter devices on Wi-Fi/LAN."""
    probe_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" '
        'xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" '
        'xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" '
        'xmlns:dn="http://www.onvif.org/ver10/network/wsdl">'
        "<e:Header>"
        f"<w:MessageID>uuid:{uuid.uuid4()}</w:MessageID>"
        "<w:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To>"
        "<w:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action>"
        "</e:Header>"
        "<e:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></e:Body>"
        "</e:Envelope>"
    ).encode("utf-8")

    found_hosts: dict[str, str] = {}
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    try:
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 2)
        sock.settimeout(timeout_sec)
        sock.sendto(probe_xml, ("239.255.255.250", 3702))
        while True:
            data, addr = sock.recvfrom(8192)
            ip = addr[0]
            payload = data.decode("utf-8", errors="ignore")
            label = "Kamera IP · ONVIF Profile S"
            if "tapo" in payload.lower() or ":2020" in payload.lower():
                label = "CCTV Wi-Fi TP-Link Tapo (ONVIF)"
            elif "hikvision" in payload.lower():
                label = "CCTV Hikvision (ONVIF)"
            elif "dahua" in payload.lower() or "imou" in payload.lower():
                label = "CCTV Dahua / Imou (ONVIF)"
            found_hosts[ip] = label
    except OSError:
        pass
    finally:
        sock.close()
    return found_hosts


def _probe_host_ports(
    ip: str, ports: tuple[int, ...] = (554, 2020, 8554, 8080, 81), timeout: float = 0.22
) -> tuple[str, list[int]]:
    open_ports: list[int] = []
    for port in ports:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(timeout)
        try:
            if s.connect_ex((ip, port)) == 0:
                open_ports.append(port)
        except OSError:
            pass
        finally:
            s.close()
    return ip, open_ports


def discover_network_cameras() -> list[DiscoveredCamera]:
    """Discover Wi-Fi / LAN CCTV cameras via ONVIF multicast + fast /24 port probe."""
    onvif_map = _onvif_ws_discovery(timeout_sec=0.75)
    local_ips = _get_active_private_ipv4_addresses()

    candidate_ips: set[str] = set(onvif_map.keys())
    self_ips = set(local_ips)

    for lip in local_ips:
        # Skip VirtualBox host-only default subnet 192.168.56.x unless ONVIF answered
        if lip.startswith("192.168.56."):
            continue
        net = ipaddress.ip_network(f"{lip}/24", strict=False)
        for host in net.hosts():
            hip = str(host)
            if hip not in self_ips:
                candidate_ips.add(hip)

    host_ports: dict[str, list[int]] = {}
    if candidate_ips:
        with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
            futures = [
                pool.submit(_probe_host_ports, ip) for ip in sorted(candidate_ips)
            ]
            for fut in concurrent.futures.as_completed(futures):
                ip, ports = fut.result()
                if ports or ip in onvif_map:
                    host_ports[ip] = ports

    discovered: list[DiscoveredCamera] = []
    for ip in sorted(host_ports.keys()):
        ports = host_ports[ip]
        if ip in onvif_map:
            label = onvif_map[ip]
        elif 2020 in ports:
            label = "CCTV Wi-Fi TP-Link Tapo"
        elif 554 in ports or 8554 in ports:
            label = "Kamera CCTV / NVR (RTSP)"
        elif 81 in ports:
            label = "Kamera Wi-Fi MJPEG (ESP32-CAM)"
        else:
            label = "Kamera Wi-Fi HTTP / IP Webcam"

        if 2020 in ports or "tapo" in label.lower():
            preset = "tapo_sub"
            source = f"rtsp://{ip}:554/stream2"
            needs_creds = True
        elif 554 in ports or 8554 in ports or ip in onvif_map:
            port_num = 8554 if (8554 in ports and 554 not in ports) else 554
            preset = "tapo_sub"
            source = f"rtsp://{ip}:{port_num}/stream2"
            needs_creds = True
        elif 81 in ports:
            preset = "esp32_mjpeg"
            source = f"http://{ip}:81/stream"
            needs_creds = False
        else:
            preset = "http_ipwebcam"
            source = f"http://{ip}:8080/video"
            needs_creds = False

        ports_label = (
            f"Port {', '.join(str(p) for p in ports)}"
            if ports
            else "ONVIF Multicast"
        )
        discovered.append(
            DiscoveredCamera(
                id=f"net-{ip.replace('.', '-')}",
                source=source,
                label=f"{label} ({ip})",
                kind="network",
                detail=f"{ip} · {ports_label}",
                requires_credentials=needs_creds,
                suggested_preset=preset,
                host=ip,
                open_ports=tuple(ports),
            )
        )

    return discovered


def discover_all_cameras(include_network: bool = True) -> list[DiscoveredCamera]:
    """Return unified list of local webcams, virtual cameras (OBS), and Wi-Fi/LAN CCTVs."""
    cams = discover_local_and_virtual_cameras()
    if include_network:
        cams.extend(discover_network_cameras())
    return cams
