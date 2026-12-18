"""Configuration settings for SELAT FastAPI Backend."""

from __future__ import annotations

import os
from dataclasses import dataclass

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_service_role_key: str
    supabase_anon_key: str
    freshness_ttl_minutes: int
    min_ingest_interval_seconds: int
    admin_demo_secret: str
    cors_origins: list[str]
    ignore_opening_hours: bool = False

    @property
    def has_supabase(self) -> bool:
        return bool(self.supabase_url and (self.supabase_service_role_key or self.supabase_anon_key))

    @property
    def active_supabase_key(self) -> str:
        return self.supabase_service_role_key or self.supabase_anon_key


def get_settings() -> Settings:
    raw_origins = os.getenv("CORS_ORIGINS", "*").strip()
    origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]

    ignore_flag = os.getenv("IGNORE_OPENING_HOURS", "false").strip().lower()
    return Settings(
        supabase_url=os.getenv("SUPABASE_URL", "").rstrip("/"),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        supabase_anon_key=os.getenv("SUPABASE_ANON_KEY", "").strip(),
        freshness_ttl_minutes=int(os.getenv("FRESHNESS_TTL_MINUTES", "15")),
        min_ingest_interval_seconds=int(os.getenv("MIN_INGEST_INTERVAL_SECONDS", "3")),
        admin_demo_secret=os.getenv("ADMIN_DEMO_SECRET", "selat_admin_demo_2026").strip(),
        cors_origins=origins,
        ignore_opening_hours=ignore_flag in ("true", "1", "on"),
    )
