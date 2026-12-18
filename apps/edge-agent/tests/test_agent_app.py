"""End-to-end automated tests for SELAT Edge Agent config, cameras, worker, and local UI server."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient  # noqa: E402

from selat_agent.camera import (  # noqa: E402
    build_cctv_url,
    discover_local_and_virtual_cameras,
    mask_camera_source,
)
from selat_agent.config import AgentConfig, get_ui_dir  # noqa: E402
from selat_agent.server import create_local_agent_app  # noqa: E402
from datetime import datetime
from selat_agent.worker import (  # noqa: E402
    WIB_TZ,
    EdgeAgentSupervisor,
    evaluate_wib_room_schedule,
)


class EdgeAgentApplicationTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        self.cfg_path = Path(self._tmp_dir.name) / "config.json"
        os.environ["SELAT_AGENT_CONFIG_PATH"] = str(self.cfg_path)

    def tearDown(self) -> None:
        os.environ.pop("SELAT_AGENT_CONFIG_PATH", None)
        self._tmp_dir.cleanup()

    def test_ui_html_exists_and_has_zero_em_dashes(self) -> None:
        ui_file = get_ui_dir() / "index.html"
        self.assertTrue(ui_file.is_file())
        content = ui_file.read_text(encoding="utf-8")
        self.assertNotIn("\u2014", content, "UI HTML must not contain em-dashes")
        self.assertIn("OBS Virtual Camera", content)
        self.assertNotIn("hybridModeCheck", content)
        self.assertNotIn("autoSleepCheck", content)
        self.assertIn("navBtnApi", content)
        self.assertIn("navBtnMonitor", content)
        self.assertIn("navBtnPair", content)
        self.assertIn("viewStreamDetail", content)
        self.assertIn("detailSnapshotImg", content)
        self.assertIn("detailRoiCanvas", content)
        self.assertNotIn("inspectorDrawer", content)
        self.assertNotIn("toggleDrawerLivePreview", content)
        self.assertIn("PlusJakartaSans-Variable.woff2", content)
        self.assertIn("JetBrainsMono-Variable.woff2", content)
        self.assertIn("seg-meter", content)
        self.assertIn("hero-banner", content)
        self.assertIn("pairStep1", content)
        self.assertIn("pairStep2", content)
        self.assertIn("pairStep3", content)
        self.assertIn("roiCanvas", content)
        self.assertIn("Ambil Ulang Foto", content)
        self.assertIn("Edit Zona ROI", content)
        self.assertIn("camAdvancedToggle", content)
        self.assertIn("Aktifkan Pemantauan", content)
        self.assertIn("selyApiMascot", content)
        self.assertIn("selyMonitorMascot", content)
        self.assertIn("selyPairMascot", content)
        self.assertIn("sidebarProfileCard", content)
        self.assertIn("Riwayat Data Terkirim", content)
        self.assertIn("rescanIcon", content)
        self.assertIn("langSwitcher", content)
        self.assertIn("langBtnId", content)
        self.assertIn("langBtnEn", content)
        self.assertIn("selat_edge_lang", content)
        self.assertIn("function setLanguage", content)
        self.assertIn("agentOfflineBanner", content)
        self.assertIn("function setLocalServerOnline", content)
        self.assertIn("detailDeleteBtn", content)
        self.assertIn("pairSuccessModal", content)
        self.assertIn("publishPairedRoomNow", content)

        import re

        used_keys = set(
            re.findall(
                r'data-i18n(?:-(?:html|placeholder|aria|title|alt))?="([^"]+)"',
                content,
            )
        )
        self.assertGreater(len(used_keys), 40)
        missing_en = [k for k in sorted(used_keys) if f'"{k}":' not in content]
        self.assertEqual(
            missing_en,
            [],
            f"Missing English translations in I18N_EN: {missing_en}",
        )
        self.assertNotIn("5 Kiriman Terakhir", content)
        self.assertNotIn("detailPerf", content)
        self.assertNotIn("Langkah 2 dari 3", content)
        self.assertNotIn("Agen tetap memantau hemat RAM", content)
        self.assertNotIn("Body Fallback=", content)
        self.assertNotIn("Ikuti 3 langkah singkat:", content)
        self.assertNotIn("apiBaseUrlInput", content)
        self.assertNotIn("viewModeTableBtn", content)
        self.assertNotIn("Tabel Padat", content)
        self.assertNotIn("Identitas Perangkat CCTV Lokal", content)
        self.assertNotIn("quick-create", content, "Room creation must live in Admin Web only")
        self.assertNotIn("Ruang Baru", content, "Room creation UI must not exist in Edge Agent")

    def test_cctv_url_presets_and_password_masking(self) -> None:
        tapo_url = build_cctv_url(
            preset_id="tapo_sub",
            host="192.168.1.42",
            username="fasilkom_cam",
            password="SecretPassword123!",
        )
        self.assertIn("rtsp://fasilkom_cam:", tapo_url)
        self.assertTrue(tapo_url.endswith("@192.168.1.42:554/stream2"))

        masked = mask_camera_source(tapo_url)
        self.assertNotIn("SecretPassword123", masked)
        self.assertIn("fasilkom_cam:••••@192.168.1.42:554/stream2", masked)

        hik_url = build_cctv_url(
            preset_id="hikvision_sub",
            host="10.0.0.15",
            username="admin",
            password="pw",
            channel=3,
        )
        self.assertTrue(hik_url.endswith("/Streaming/Channels/302"))

    def test_auto_sleep_wib_schedule_evaluation(self) -> None:
        hours = {
            "mon_fri": {"open": "08:00", "close": "21:00"},
            "sat": {"open": "08:00", "close": "16:00"},
            "sun": None,
        }
        # Friday 03:05 WIB -> Closed (Auto-Sleep)
        fri_3am = datetime(2026, 12, 11, 3, 5, tzinfo=WIB_TZ)
        is_open, label = evaluate_wib_room_schedule(hours, False, now_wib=fri_3am)
        self.assertFalse(is_open)
        self.assertIn("08.00", label)

        # Friday 10:30 WIB -> Open
        fri_10am = datetime(2026, 12, 11, 10, 30, tzinfo=WIB_TZ)
        is_open2, _ = evaluate_wib_room_schedule(hours, False, now_wib=fri_10am)
        self.assertTrue(is_open2)

        # Friday 10:30 WIB but Admin temporarily closed -> Closed (Auto-Sleep)
        is_open3, label3 = evaluate_wib_room_schedule(hours, True, now_wib=fri_10am)
        self.assertFalse(is_open3)
        self.assertIn("Admin", label3)

    def test_multi_camera_supervisor_and_local_control_server(self) -> None:
        cfg = AgentConfig(
            api_key="selat_fk_fasilkom_demo2026_stackitb",
            faculty_id="22222222-2222-4222-8222-222222222201",
            faculty_slug="fasilkom",
            faculty_name="Fakultas Ilmu Komputer",
            faculty_short_name="Fasilkom",
            campus_name="Universitas Indonesia",
        )
        cfg.save(self.cfg_path)

        sup = EdgeAgentSupervisor(config=AgentConfig.load(self.cfg_path))
        # Keep background scheduler paused so tests never touch physical cameras
        sup.set_global_paused(True)
        app = create_local_agent_app(sup)

        try:
            with TestClient(app) as client:
                r_html = client.get("/")
                self.assertEqual(r_html.status_code, 200)
                self.assertIn("SELAT Edge Agent", r_html.text)

                # Offline bundled variable fonts (.woff2) must be served cleanly & safely
                r_f1 = client.get("/fonts/PlusJakartaSans-Variable.woff2")
                self.assertEqual(r_f1.status_code, 200)
                self.assertGreater(len(r_f1.content), 10000)

                r_f2 = client.get("/fonts/JetBrainsMono-Variable.woff2")
                self.assertEqual(r_f2.status_code, 200)
                self.assertGreater(len(r_f2.content), 10000)

                r_f_bad = client.get("/fonts/..%2Findex.html")
                self.assertEqual(r_f_bad.status_code, 404)

                # Offline bundled Sely mascot SVGs must be served cleanly & safely
                for svg_name in ("sely-lambai.svg", "sely-senyum.svg", "sely-terbang.svg"):
                    r_svg = client.get(f"/brand/{svg_name}")
                    self.assertEqual(r_svg.status_code, 200)
                    self.assertIn("image/svg+xml", r_svg.headers.get("content-type", ""))
                    self.assertIn("<svg", r_svg.text)

                r_svg_bad = client.get("/brand/..%2Findex.html")
                self.assertEqual(r_svg_bad.status_code, 404)

                # Add Camera 1 (USB Webcam -> Study Area)
                r_add1 = client.post(
                    "/api/streams",
                    json={
                        "room_id": "55555555-5555-4555-8555-555555555501",
                        "room_name": "Study Area Gedung Baru",
                        "building_location": "Gedung Baru Fasilkom Lt 1",
                        "capacity": 36,
                        "camera_source": "1",
                        "camera_label": "USB Webcam HD",
                        "camera_kind": "local",
                        "hybrid_mode": True,
                        "interval_seconds": 5,
                        "is_temporarily_closed": True,
                    },
                )
                self.assertEqual(r_add1.status_code, 200)
                s1_id = r_add1.json()["stream_id"]

                # Add Camera 2 (Wi-Fi Tapo CCTV -> Ruang Baca Fasilkom) with Include Polygon ROI
                roi_poly = [[0.15, 0.25], [0.85, 0.25], [0.85, 0.88], [0.15, 0.88]]
                r_add2 = client.post(
                    "/api/streams",
                    json={
                        "room_id": "55555555-5555-4555-8555-555555555503",
                        "room_name": "Ruang Baca Fasilkom",
                        "building_location": "Gedung Lama Fasilkom Lt 2",
                        "capacity": 30,
                        "camera_source": "rtsp://cam:rahasia@192.168.1.50:554/stream2",
                        "camera_label": "CCTV Tapo C200C",
                        "camera_kind": "network",
                        "hybrid_mode": False,
                        "interval_seconds": 120,
                        "is_temporarily_closed": True,
                        "roi_polygon": roi_poly,
                    },
                )
                self.assertEqual(r_add2.status_code, 200)
                s2_id = r_add2.json()["stream_id"]

                r_state = client.get("/api/state")
                self.assertEqual(r_state.status_code, 200)
                self.assertIn("no-store", r_state.headers.get("cache-control", ""))
                state = r_state.json()
                self.assertEqual(state["config"]["campus_name"], "Universitas Indonesia")
                self.assertEqual(len(state["streams"]), 2)
                self.assertEqual(state["stored_images_on_disk"], 0)
                # Ensure RTSP password is masked & ROI polygon is exposed in /api/state
                s2_state = next(
                    s for s in state["streams"] if s["stream_id"] == s2_id
                )
                self.assertNotIn("rahasia", s2_state["camera_source_masked"])
                self.assertEqual(s2_state["status"], "tidur_terjadwal")
                self.assertTrue(s2_state["roi_active"])
                self.assertEqual(len(s2_state["roi_polygon"]), 4)

                # Test RAM-only calibration snapshot & 1-click ROI test against a temporary synthetic image
                import cv2
                import numpy as np

                sample_img_path = Path(self._tmp_dir.name) / "sample_room.jpg"
                cv2.imwrite(str(sample_img_path), np.full((360, 640, 3), 200, dtype=np.uint8))

                r_snap = client.post(
                    "/api/cameras/snapshot",
                    json={"camera_source": str(sample_img_path)},
                )
                self.assertEqual(r_snap.status_code, 200)
                self.assertTrue(
                    r_snap.json()["preview_data_url"].startswith("data:image/jpeg;base64,")
                )

                r_test_roi = client.post(
                    "/api/streams/test",
                    json={
                        "camera_source": str(sample_img_path),
                        "hybrid_mode": True,
                        "room_id": None,
                        "send_to_server": False,
                        "roi_polygon": roi_poly,
                    },
                )
                self.assertEqual(r_test_roi.status_code, 200)
                self.assertTrue(r_test_roi.json()["roi_active"])
                self.assertEqual(r_test_roi.json()["total_count"], 0)

                # Patch HYBRID_MODE, pause & ROI reset on Camera 1 / Camera 2
                r_patch = client.patch(
                    f"/api/streams/{s1_id}",
                    json={"hybrid_mode": False, "enabled": False, "roi_polygon": roi_poly},
                )
                self.assertEqual(r_patch.status_code, 200)

                # Verify persisted to config.json on disk
                reloaded = AgentConfig.load(self.cfg_path)
                self.assertEqual(len(reloaded.streams), 2)
                self.assertEqual(len(reloaded.streams[0].roi_polygon), 4)
                self.assertEqual(len(reloaded.streams[1].roi_polygon), 4)

                # Reset ROI back to Full Frame ([])
                r_reset_roi = client.patch(
                    f"/api/streams/{s2_id}",
                    json={"roi_polygon": []},
                )
                self.assertEqual(r_reset_roi.status_code, 200)
                s2_after = next(
                    s for s in r_reset_roi.json()["state"]["streams"] if s["stream_id"] == s2_id
                )
                self.assertFalse(s2_after["roi_active"])
                self.assertEqual(s2_after["roi_polygon"], [])

                # Delete Camera 1
                r_del = client.delete(f"/api/streams/{s1_id}")
                self.assertEqual(r_del.status_code, 200)
                self.assertEqual(len(r_del.json()["state"]["streams"]), 1)

                # Verify ONNX detector auto-unloads cleanly when paused / sleeping
                import numpy as np

                dummy_frame = np.zeros((480, 640, 3), dtype=np.uint8)
                res_inf = sup._infer_frame(dummy_frame, hybrid_mode=True)
                self.assertEqual(res_inf.total_count, 0)
                self.assertIsNotNone(sup._detector)

                sup.set_global_paused(True)
                self.assertIsNone(
                    sup._detector,
                    "ONNX detector must unload from RAM when globally paused",
                )
        finally:
            sup.shutdown()

    def test_pairing_configures_draft_room_and_modal_publish_endpoint(self) -> None:
        cfg = AgentConfig(
            api_key="selat_fk_fasilkom_demo2026_stackitb",
            faculty_id="22222222-2222-4222-8222-222222222201",
            faculty_slug="fasilkom",
            faculty_name="Fakultas Ilmu Komputer",
            faculty_short_name="Fasilkom",
            campus_name="Universitas Indonesia",
        )
        cfg.save(self.cfg_path)

        sup = EdgeAgentSupervisor(config=AgentConfig.load(self.cfg_path))
        sup.set_global_paused(True)

        # Mock remote API calls for deterministic offline verification
        def fake_configure(api_key: str, *, room_id: str) -> dict:
            return {
                "room_id": room_id,
                "room_name": "Ruang Draft Baru",
                "previous_status": "draft",
                "publication_status": "configured",
                "is_paired": True,
                "should_prompt_publish": True,
            }

        def fake_publish(api_key: str, *, room_id: str) -> dict:
            return {
                "room_id": room_id,
                "room_name": "Ruang Draft Baru",
                "previous_status": "configured",
                "publication_status": "published",
            }

        sup.api_client.mark_room_configured = fake_configure  # type: ignore[method-assign]
        sup.api_client.publish_room = fake_publish  # type: ignore[method-assign]
        app = create_local_agent_app(sup)

        try:
            with TestClient(app) as client:
                room_id = "55555555-5555-4555-8555-555555555599"
                r_pair = client.post(
                    "/api/streams",
                    json={
                        "room_id": room_id,
                        "room_name": "Ruang Draft Baru",
                        "building_location": "Gedung Baru Lt 4",
                        "capacity": 30,
                        "camera_source": "0",
                        "camera_label": "Webcam Utama",
                        "publication_status": "draft",
                        "is_temporarily_closed": True,
                    },
                )
                self.assertEqual(r_pair.status_code, 200)
                body = r_pair.json()
                self.assertTrue(body["pairing_result"]["ok"])
                self.assertEqual(body["pairing_result"]["previous_status"], "draft")
                self.assertEqual(body["pairing_result"]["publication_status"], "configured")
                self.assertTrue(body["pairing_result"]["should_prompt_publish"])
                self.assertEqual(body["state"]["streams"][0]["publication_status"], "configured")

                # Modal "Ya, Publikasikan Sekarang" calls /api/rooms/{id}/publish
                r_pub = client.post(f"/api/rooms/{room_id}/publish")
                self.assertEqual(r_pub.status_code, 200)
                pub_body = r_pub.json()
                self.assertEqual(pub_body["result"]["publication_status"], "published")
                self.assertEqual(pub_body["state"]["streams"][0]["publication_status"], "published")
        finally:
            sup.shutdown()


if __name__ == "__main__":
    unittest.main()
