"""Single pure priority status engine for SELAT rooms and CCTV connections.

Strict room status evaluation order (Tugas No. 2 & Semifinal Section 4.4):
  1. Tutup                   — outside operating hours OR is_temporarily_closed = True
  2. Tidak Ada Data Terkini  — no reading yet OR last_captured_at > freshness_ttl_minutes
  3. Kosong / Sepi / Ramai / Penuh — live occupancy band (0%, 1-49%, 50-84%, >=85%)
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

WIB_FALLBACK = timezone(timedelta(hours=7), name="WIB")


def get_campus_tz(tz_name: str = "Asia/Jakarta") -> timezone | ZoneInfo:
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        # Asia/Jakarta (WIB) is permanently UTC+7 without daylight saving
        if tz_name in ("Asia/Jakarta", "WIB"):
            return WIB_FALLBACK
        return timezone.utc


def parse_iso_dt(value: datetime | str | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _hm_to_minutes(hm: str) -> int:
    parts = hm.strip().split(":")
    return int(parts[0]) * 60 + int(parts[1])


def is_within_opening_hours(
    opening_hours: dict[str, Any] | None,
    now_local: datetime,
) -> tuple[bool, str | None]:
    """Return (is_open_now, today_schedule_label)."""
    if not opening_hours:
        return True, "08.00 – 20.00"

    wd = now_local.weekday()  # 0=Mon .. 4=Fri, 5=Sat, 6=Sun
    if wd < 5:
        slot = opening_hours.get("mon_fri")
    elif wd == 5:
        slot = opening_hours.get("sat")
    else:
        slot = opening_hours.get("sun")

    if not slot or not isinstance(slot, dict):
        return False, "Tutup hari ini"

    open_str = slot.get("open")
    close_str = slot.get("close")
    if not open_str or not close_str:
        return False, "Tutup hari ini"

    label = f"{open_str.replace(':', '.')} – {close_str.replace(':', '.')}"
    now_mins = now_local.hour * 60 + now_local.minute
    open_mins = _hm_to_minutes(open_str)
    close_mins = _hm_to_minutes(close_str)

    return (open_mins <= now_mins < close_mins), label


@dataclass(frozen=True)
class EvaluatedRoomState:
    status: str  # Tutup | Tidak Ada Data Terkini | Kosong | Sepi | Ramai | Penuh
    connection_status: str  # belum_terhubung | terhubung | terputus
    connection_label: str
    occupancy_count: int | None
    occupancy_pct: int | None
    is_data_fresh: bool
    minutes_since_update: int | None
    today_hours_label: str | None


def evaluate_room_state(
    *,
    capacity: int,
    opening_hours: dict[str, Any] | None,
    is_temporarily_closed: bool,
    is_paired: bool,
    last_occupancy_count: int | None,
    last_captured_at: datetime | str | None,
    freshness_ttl_minutes: int = 15,
    campus_timezone: str = "Asia/Jakarta",
    now_utc: datetime | None = None,
    ignore_opening_hours: bool = False,
) -> EvaluatedRoomState:
    current_utc = now_utc or datetime.now(timezone.utc)
    if current_utc.tzinfo is None:
        current_utc = current_utc.replace(tzinfo=timezone.utc)

    tz = get_campus_tz(campus_timezone)
    now_local = current_utc.astimezone(tz)
    captured_utc = parse_iso_dt(last_captured_at)

    minutes_ago: int | None = None
    is_fresh = False
    if captured_utc is not None:
        delta_sec = max(0.0, (current_utc - captured_utc).total_seconds())
        minutes_ago = int(delta_sec // 60)
        is_fresh = delta_sec <= (freshness_ttl_minutes * 60)

    # 1. Evaluate opening hours & CCTV / Edge Agent connection health
    is_open_schedule, today_label = is_within_opening_hours(opening_hours, now_local)
    is_closed_now = is_temporarily_closed or (
        not ignore_opening_hours and not is_open_schedule
    )

    if not is_paired and captured_utc is None:
        conn_status = "belum_terhubung"
        conn_label = "Belum terhubung CCTV"
    elif is_fresh:
        conn_status = "terhubung"
        conn_label = "Terhubung"
    elif is_closed_now:
        conn_status = "tidur_terjadwal"
        conn_label = "Tidur terjadwal"
    else:
        conn_status = "terputus"
        conn_label = (
            f"Terputus {minutes_ago} mnt" if minutes_ago is not None else "Terputus"
        )

    # 2. Strict Priority 1: Tutup (outside opening hours OR temporarily closed by Admin)
    if is_closed_now:
        return EvaluatedRoomState(
            status="Tutup",
            connection_status=conn_status,
            connection_label=conn_label,
            occupancy_count=None,
            occupancy_pct=None,
            is_data_fresh=is_fresh,
            minutes_since_update=minutes_ago,
            today_hours_label="Tutup sementara" if is_temporarily_closed else today_label,
        )

    # 3. Strict Priority 2: Tidak Ada Data Terkini (unpaired, null count, or > TTL)
    if not is_fresh or last_occupancy_count is None:
        return EvaluatedRoomState(
            status="Tidak Ada Data Terkini",
            connection_status=conn_status,
            connection_label=conn_label,
            occupancy_count=None,
            occupancy_pct=None,
            is_data_fresh=False,
            minutes_since_update=minutes_ago,
            today_hours_label=today_label,
        )

    # 4. Strict Priority 3: Live Occupancy Band (Kosong / Sepi / Ramai / Penuh)
    safe_cap = max(1, capacity)
    raw_pct = (last_occupancy_count / safe_cap) * 100.0
    display_pct = min(100, max(0, round(raw_pct)))

    if last_occupancy_count == 0:
        band_status = "Kosong"
    elif raw_pct < 50.0:
        band_status = "Sepi"
    elif raw_pct < 85.0:
        band_status = "Ramai"
    else:
        band_status = "Penuh"

    return EvaluatedRoomState(
        status=band_status,
        connection_status=conn_status,
        connection_label=conn_label,
        occupancy_count=last_occupancy_count,
        occupancy_pct=display_pct,
        is_data_fresh=True,
        minutes_since_update=minutes_ago,
        today_hours_label=today_label,
    )
