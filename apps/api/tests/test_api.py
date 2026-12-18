"""Automated verification suite for Tugas No. 2 (SELAT FastAPI + Status Engine)."""

from __future__ import annotations

import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

# Ensure apps/api is on path and force in-memory deterministic mode + 0s rate-limit for fast test suite
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_ANON_KEY"] = ""
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""
os.environ["MIN_INGEST_INTERVAL_SECONDS"] = "0"
os.environ["IGNORE_OPENING_HOURS"] = "false"

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from selat_api.status_engine import evaluate_room_state  # noqa: E402
from selat_api.store import DEMO_FASILKOM_KEY  # noqa: E402


class StatusEnginePriorityTests(unittest.TestCase):
    def setUp(self) -> None:
        self.hours = {
            "mon_fri": {"open": "08:00", "close": "20:00"},
            "sat": {"open": "08:00", "close": "16:00"},
            "sun": None,
        }
        # Wednesday 14:00 WIB == 07:00 UTC
        self.wed_14_wib_utc = datetime(2026, 12, 9, 7, 0, 0, tzinfo=timezone.utc)
        # Wednesday 22:30 WIB == 15:30 UTC (outside 08:00-20:00)
        self.wed_2230_wib_utc = datetime(2026, 12, 9, 15, 30, 0, tzinfo=timezone.utc)

    def test_priority_1_tutup_overrides_everything(self) -> None:
        # Outside operating hours even with fresh data -> Tutup
        st_night = evaluate_room_state(
            capacity=40,
            opening_hours=self.hours,
            is_temporarily_closed=False,
            is_paired=True,
            last_occupancy_count=15,
            last_captured_at=self.wed_2230_wib_utc - timedelta(minutes=1),
            now_utc=self.wed_2230_wib_utc,
        )
        self.assertEqual(st_night.status, "Tutup")
        self.assertIsNone(st_night.occupancy_count)

        # Outside operating hours with stale reading (>15 min) -> Tutup & tidur_terjadwal (Eco-Sleep)
        st_sleep = evaluate_room_state(
            capacity=40,
            opening_hours=self.hours,
            is_temporarily_closed=False,
            is_paired=True,
            last_occupancy_count=15,
            last_captured_at=self.wed_2230_wib_utc - timedelta(minutes=45),
            now_utc=self.wed_2230_wib_utc,
        )
        self.assertEqual(st_sleep.status, "Tutup")
        self.assertEqual(st_sleep.connection_status, "tidur_terjadwal")
        self.assertEqual(st_sleep.connection_label, "Tidur terjadwal")

        # Temporarily closed during open hours -> Tutup
        st_temp = evaluate_room_state(
            capacity=40,
            opening_hours=self.hours,
            is_temporarily_closed=True,
            is_paired=True,
            last_occupancy_count=10,
            last_captured_at=self.wed_14_wib_utc - timedelta(minutes=1),
            now_utc=self.wed_14_wib_utc,
        )
        self.assertEqual(st_temp.status, "Tutup")

    def test_priority_2_tidak_ada_data_terkini(self) -> None:
        # Unpaired room -> status Tidak Ada Data Terkini & connection belum_terhubung
        st_unpaired = evaluate_room_state(
            capacity=40,
            opening_hours=self.hours,
            is_temporarily_closed=False,
            is_paired=False,
            last_occupancy_count=None,
            last_captured_at=None,
            now_utc=self.wed_14_wib_utc,
        )
        self.assertEqual(st_unpaired.status, "Tidak Ada Data Terkini")
        self.assertEqual(st_unpaired.connection_status, "belum_terhubung")

        # Paired room but stale (>15 min) -> Tidak Ada Data Terkini & connection terputus
        st_stale = evaluate_room_state(
            capacity=40,
            opening_hours=self.hours,
            is_temporarily_closed=False,
            is_paired=True,
            last_occupancy_count=12,
            last_captured_at=self.wed_14_wib_utc - timedelta(minutes=16),
            now_utc=self.wed_14_wib_utc,
        )
        self.assertEqual(st_stale.status, "Tidak Ada Data Terkini")
        self.assertEqual(st_stale.connection_status, "terputus")

    def test_priority_3_occupancy_bands(self) -> None:
        fresh = self.wed_14_wib_utc - timedelta(minutes=2)
        cases = [
            (0, "Kosong", 0),
            (10, "Sepi", 25),   # 25% -> 1..49%
            (20, "Ramai", 50),  # 50% -> 50..84%
            (33, "Ramai", 82),  # 82.5% -> 50..84%
            (34, "Penuh", 85),  # 85% -> >=85%
            (45, "Penuh", 100), # >100% clamped display pct to 100
        ]
        for count, expected_status, expected_pct in cases:
            st = evaluate_room_state(
                capacity=40,
                opening_hours=self.hours,
                is_temporarily_closed=False,
                is_paired=True,
                last_occupancy_count=count,
                last_captured_at=fresh,
                now_utc=self.wed_14_wib_utc,
            )
            self.assertEqual(st.status, expected_status)
            self.assertEqual(st.occupancy_pct, expected_pct)
            self.assertEqual(st.connection_status, "terhubung")

    def test_ignore_opening_hours_shows_occupancy_after_closing_but_keeps_temp_closed(self) -> None:
        st_demo = evaluate_room_state(
            capacity=40,
            opening_hours=self.hours,
            is_temporarily_closed=False,
            is_paired=True,
            last_occupancy_count=15,
            last_captured_at=self.wed_2230_wib_utc - timedelta(minutes=1),
            now_utc=self.wed_2230_wib_utc,
            ignore_opening_hours=True,
        )
        self.assertEqual(st_demo.status, "Sepi")
        self.assertEqual(st_demo.occupancy_count, 15)
        self.assertEqual(st_demo.today_hours_label, "08.00 – 20.00")

        st_temp_closed = evaluate_room_state(
            capacity=40,
            opening_hours=self.hours,
            is_temporarily_closed=True,
            is_paired=True,
            last_occupancy_count=15,
            last_captured_at=self.wed_2230_wib_utc - timedelta(minutes=1),
            now_utc=self.wed_2230_wib_utc,
            ignore_opening_hours=True,
        )
        self.assertEqual(st_temp_closed.status, "Tutup")
        self.assertIsNone(st_temp_closed.occupancy_count)


class ApiEndpointsIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(main.app)

    def test_docs_and_openapi_available(self) -> None:
        r_docs = self.client.get("/docs")
        self.assertEqual(r_docs.status_code, 200)
        r_schema = self.client.get("/openapi.json")
        self.assertEqual(r_schema.status_code, 200)
        self.assertIn("/api/v1/occupancy", r_schema.json()["paths"])

    def test_edge_agent_onboarding_and_ingest_flow(self) -> None:
        # 1. Reject missing/wrong API key
        self.assertEqual(self.client.get("/api/v1/agent/rooms").status_code, 401)
        self.assertEqual(
            self.client.get("/api/v1/agent/rooms", headers={"X-API-Key": "wrong"}).status_code,
            401,
        )

        # 2. Valid Fasilkom key recognizes Fasilkom UI & shows 1 unconnected room
        headers = {"X-API-Key": DEMO_FASILKOM_KEY}
        r_agent = self.client.get("/api/v1/agent/rooms", headers=headers)
        self.assertEqual(r_agent.status_code, 200)
        data = r_agent.json()
        self.assertEqual(data["faculty"]["short_name"], "Fasilkom")
        self.assertGreaterEqual(data["unconnected_count"], 1)

        # 3. Connect camera & ingest occupancy to the previously unconnected Fasilkom room
        unpaired_room_id = "55555555-5555-4555-8555-555555555503"
        r_ingest = self.client.post(
            "/api/v1/occupancy",
            headers=headers,
            json={
                "room_id": unpaired_room_id,
                "occupancy_count": 7,
                "agent_version": "1.0.2",
                "agent_instance_id": "LAPTOP-GANGSAR",
                "camera_health": "ok",
            },
        )
        self.assertEqual(r_ingest.status_code, 202)
        ing = r_ingest.json()
        self.assertEqual(ing["effective_count"], 7)
        self.assertEqual(ing["connection_status"], "terhubung")

        # 4. Reject cross-faculty room ingest (Fasilkom key -> Perpusat room) with 403
        perpus_room_id = "55555555-5555-4555-8555-555555555504"
        r_cross = self.client.post(
            "/api/v1/occupancy",
            headers=headers,
            json={"room_id": perpus_room_id, "occupancy_count": 5},
        )
        self.assertEqual(r_cross.status_code, 403)

        # 5. Reject implausible count (> 3x capacity) with 422
        r_huge = self.client.post(
            "/api/v1/occupancy",
            headers=headers,
            json={"room_id": unpaired_room_id, "occupancy_count": 999},
        )
        self.assertEqual(r_huge.status_code, 422)

        # 6. Strict Separation of Concerns: Edge Agent cannot create rooms (Admin Web only)
        r_forbidden_create = self.client.post(
            "/api/v1/agent/rooms",
            headers=headers,
            json={
                "name": "Ruang Kolaborasi AI",
                "building_location": "Gedung Baru Fasilkom Lt 4",
                "capacity": 25,
            },
        )
        self.assertEqual(r_forbidden_create.status_code, 405)

    def test_admin_key_rotation_shows_once_then_masks(self) -> None:
        admin_headers = {"Authorization": "Bearer selat_admin_demo_2026"}
        r_rot = self.client.post(
            "/api/v1/admin/api-keys/rotate?revoke_previous=false",
            headers=admin_headers,
        )
        self.assertEqual(r_rot.status_code, 201)
        rot_body = r_rot.json()
        self.assertTrue(rot_body["plaintext_key"].startswith("selat_fk_fasilkom_"))
        self.assertIn("••••", rot_body["key_masked"])

        # Subsequent GET /api/v1/admin/api-keys never exposes plaintext_key
        r_list = self.client.get("/api/v1/admin/api-keys", headers=admin_headers)
        self.assertEqual(r_list.status_code, 200)
        for item in r_list.json():
            self.assertNotIn("plaintext_key", item)
            self.assertIn("••••", item["key_masked"])

    def test_admin_privacy_toggle_updates_faculty_setting(self) -> None:
        admin_headers = {"Authorization": "Bearer selat_admin_demo_2026"}
        r_on = self.client.patch(
            "/api/v1/admin/privacy",
            headers=admin_headers,
            json={"require_campus_login": True},
        )
        self.assertEqual(r_on.status_code, 200)
        self.assertTrue(r_on.json()["require_campus_login"])

        r_facs = self.client.get("/api/v1/faculties")
        self.assertEqual(r_facs.status_code, 200)
        fasilkom = next(f for f in r_facs.json() if f["slug"] == "fasilkom")
        self.assertTrue(fasilkom["require_campus_login"])

        r_off = self.client.patch(
            "/api/v1/admin/privacy",
            headers=admin_headers,
            json={"require_campus_login": False},
        )
        self.assertEqual(r_off.status_code, 200)
        self.assertFalse(r_off.json()["require_campus_login"])

    def test_admin_room_photo_urls_optional_and_max_three(self) -> None:
        admin_headers = {"Authorization": "Bearer selat_admin_demo_2026"}

        # 1. Create room without photos -> defaults to empty list
        r_create = self.client.post(
            "/api/v1/admin/rooms",
            headers=admin_headers,
            json={
                "name": "Ruang Uji Foto",
                "building_location": "Gedung Baru Lt 4",
                "capacity": 24,
            },
        )
        self.assertEqual(r_create.status_code, 201)
        created = r_create.json()
        room_id = created["id"]
        self.assertEqual(created["photo_urls"], [])

        # 2. Update with 2 valid photo URLs
        sample_urls = [
            "https://dmnxmgapcxssbhkeowoc.supabase.co/storage/v1/object/public/room-photos/f/r/1.webp",
            "https://dmnxmgapcxssbhkeowoc.supabase.co/storage/v1/object/public/room-photos/f/r/2.webp",
        ]
        r_patch = self.client.patch(
            f"/api/v1/admin/rooms/{room_id}",
            headers=admin_headers,
            json={"photo_urls": sample_urls},
        )
        self.assertEqual(r_patch.status_code, 200)
        self.assertEqual(r_patch.json()["photo_urls"], sample_urls)

        r_get = self.client.get(f"/api/v1/rooms/{room_id}")
        self.assertEqual(r_get.status_code, 404)

        # Publish so public endpoint exposes photo_urls
        r_pub = self.client.patch(
            f"/api/v1/admin/rooms/{room_id}",
            headers=admin_headers,
            json={"publication_status": "published"},
        )
        self.assertEqual(r_pub.status_code, 200)

        r_get_pub = self.client.get(f"/api/v1/rooms/{room_id}")
        self.assertEqual(r_get_pub.status_code, 200)
        self.assertEqual(r_get_pub.json()["photo_urls"], sample_urls)

        # 3. Reject more than 3 photos with HTTP 422
        r_too_many = self.client.patch(
            f"/api/v1/admin/rooms/{room_id}",
            headers=admin_headers,
            json={
                "photo_urls": [
                    "https://example.com/1.webp",
                    "https://example.com/2.webp",
                    "https://example.com/3.webp",
                    "https://example.com/4.webp",
                ]
            },
        )
        self.assertEqual(r_too_many.status_code, 422)

        # 4. Clearing photos back to empty list works
        r_clear = self.client.patch(
            f"/api/v1/admin/rooms/{room_id}",
            headers=admin_headers,
            json={"photo_urls": []},
        )
        self.assertEqual(r_clear.status_code, 200)
        self.assertEqual(r_clear.json()["photo_urls"], [])

        # Cleanup
        r_del = self.client.delete(
            f"/api/v1/admin/rooms/{room_id}",
            headers=admin_headers,
        )
        self.assertEqual(r_del.status_code, 204)

    def test_room_publication_lifecycle_draft_configured_published(self) -> None:
        admin_headers = {"Authorization": "Bearer selat_admin_demo_2026"}
        agent_headers = {"X-API-Key": DEMO_FASILKOM_KEY}

        # 1. Newly created room starts as draft & is hidden from student portal
        r_create = self.client.post(
            "/api/v1/admin/rooms",
            headers=admin_headers,
            json={
                "name": "Ruang Uji Lifecycle",
                "building_location": "Gedung Baru Lt 5",
                "capacity": 32,
            },
        )
        self.assertEqual(r_create.status_code, 201)
        created = r_create.json()
        room_id = created["id"]
        self.assertEqual(created["publication_status"], "draft")

        public_ids = [r["id"] for r in self.client.get("/api/v1/rooms").json()["rooms"]]
        self.assertNotIn(room_id, public_ids)
        self.assertEqual(self.client.get(f"/api/v1/rooms/{room_id}").status_code, 404)

        # Visible in Admin Web & Edge Agent room lists
        admin_ids = [
            r["id"]
            for r in self.client.get("/api/v1/admin/rooms", headers=admin_headers).json()["rooms"]
        ]
        self.assertIn(room_id, admin_ids)
        agent_rooms = self.client.get("/api/v1/agent/rooms", headers=agent_headers).json()
        self.assertTrue(
            any(
                r["id"] == room_id and r["publication_status"] == "draft"
                for r in agent_rooms["rooms"]
            )
        )

        # 2. Admin cannot manually set 'configured'
        r_bad_cfg = self.client.patch(
            f"/api/v1/admin/rooms/{room_id}",
            headers=admin_headers,
            json={"publication_status": "configured"},
        )
        self.assertEqual(r_bad_cfg.status_code, 422)

        # Edge Agent cannot publish a room that is still draft
        r_premature_pub = self.client.post(
            f"/api/v1/agent/rooms/{room_id}/publish",
            headers=agent_headers,
        )
        self.assertEqual(r_premature_pub.status_code, 409)

        # 3. Edge Agent pairing automatically transitions draft -> configured (still hidden from students)
        r_cfg = self.client.post(
            f"/api/v1/agent/rooms/{room_id}/configure",
            headers=agent_headers,
            json={"agent_instance_id": "PC-TEST-01", "agent_version": "1.1.1"},
        )
        self.assertEqual(r_cfg.status_code, 200)
        cfg_body = r_cfg.json()
        self.assertEqual(cfg_body["previous_status"], "draft")
        self.assertEqual(cfg_body["publication_status"], "configured")
        self.assertTrue(cfg_body["should_prompt_publish"])
        self.assertEqual(self.client.get(f"/api/v1/rooms/{room_id}").status_code, 404)

        # 4. Edge Agent modal publish transitions configured -> published (now visible to students)
        r_pub = self.client.post(
            f"/api/v1/agent/rooms/{room_id}/publish",
            headers=agent_headers,
        )
        self.assertEqual(r_pub.status_code, 200)
        self.assertEqual(r_pub.json()["publication_status"], "published")
        self.assertEqual(self.client.get(f"/api/v1/rooms/{room_id}").status_code, 200)

        # 5. Admin pulls back to draft -> hidden again, and routine occupancy ingest does NOT overwrite draft
        r_draft = self.client.patch(
            f"/api/v1/admin/rooms/{room_id}",
            headers=admin_headers,
            json={"publication_status": "draft"},
        )
        self.assertEqual(r_draft.status_code, 200)
        self.assertEqual(r_draft.json()["publication_status"], "draft")
        self.assertEqual(self.client.get(f"/api/v1/rooms/{room_id}").status_code, 404)

        r_ing = self.client.post(
            "/api/v1/occupancy",
            headers=agent_headers,
            json={"room_id": room_id, "occupancy_count": 4},
        )
        self.assertEqual(r_ing.status_code, 202)
        admin_room_after = next(
            r
            for r in self.client.get("/api/v1/admin/rooms", headers=admin_headers).json()["rooms"]
            if r["id"] == room_id
        )
        self.assertEqual(admin_room_after["publication_status"], "draft")

        # Cleanup
        self.assertEqual(
            self.client.delete(f"/api/v1/admin/rooms/{room_id}", headers=admin_headers).status_code,
            204,
        )


if __name__ == "__main__":
    unittest.main()
