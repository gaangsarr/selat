import test from "node:test";
import assert from "node:assert/strict";
import {
  formatCompareRankBadge,
  formatCompareRankReason,
  formatRemainingDuration,
  getRemainingOpenMinutesWib,
  rankComparedRooms,
} from "./compare-ranking.ts";
import type { Room } from "./types.ts";

function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: overrides.id ?? "room-1",
    name: overrides.name ?? "Ruang Baca Utama",
    campus_id: "campus-ui",
    campus_slug: "ui",
    campus_name: "Universitas Indonesia",
    faculty_id: "fac-fasilkom",
    faculty_slug: "fasilkom",
    faculty_name: "Fakultas Ilmu Komputer",
    faculty_short_name: "Fasilkom",
    building_location: "Gedung A Lantai 2",
    capacity: overrides.capacity ?? 40,
    status: overrides.status ?? "Sepi",
    occupancy_count:
      overrides.occupancy_count !== undefined ? overrides.occupancy_count : 10,
    occupancy_pct:
      overrides.occupancy_pct !== undefined ? overrides.occupancy_pct : 25,
    connection_status: "terhubung",
    connection_label: "Terhubung",
    is_paired: true,
    agent_instance_id: "agent-1",
    agent_version: "1.0.0",
    camera_health: "ok",
    last_occupancy_count:
      overrides.occupancy_count !== undefined ? overrides.occupancy_count : 10,
    last_captured_at: "2026-12-17T06:58:00Z",
    minutes_since_update: 2,
    today_hours_label: "08.00 - 20.00",
    opening_hours: overrides.opening_hours ?? {
      mon_fri: { open: "08:00", close: "20:00" },
      sat: { open: "08:00", close: "16:00" },
      sun: null,
    },
    is_temporarily_closed: overrides.is_temporarily_closed ?? false,
    allowed_roles: ["Mahasiswa UI"],
    access_method: "Tap KTM",
    access_note: null,
    facilities: ["Wi-Fi", "Stopkontak", "AC"],
    photo_urls: [],
    publication_status: "published",
    ...overrides,
  };
}

// Kamis 17 Desember 2026, 17:00 WIB (10:00 UTC) -> sisa 3 jam untuk tutup 20:00 WIB
const THU_17_00_WIB = new Date("2026-12-17T10:00:00Z");

test("getRemainingOpenMinutesWib menghitung sisa menit WIB secara akurat untuk hari kerja, Sabtu, dan Minggu", () => {
  const schedule = {
    mon_fri: { open: "08:00", close: "20:00" },
    sat: { open: "08:00", close: "16:00" },
    sun: null,
  };

  assert.equal(getRemainingOpenMinutesWib(schedule, THU_17_00_WIB), 180);

  // Kamis 07:59 WIB -> belum buka
  const beforeOpen = new Date("2026-12-17T00:59:00Z");
  assert.equal(getRemainingOpenMinutesWib(schedule, beforeOpen), 0);

  // Kamis 20:00 WIB -> sudah tutup
  const atClose = new Date("2026-12-17T13:00:00Z");
  assert.equal(getRemainingOpenMinutesWib(schedule, atClose), 0);

  // Sabtu 15:15 WIB -> sisa 45 menit
  const satAfternoon = new Date("2026-12-19T08:15:00Z");
  assert.equal(getRemainingOpenMinutesWib(schedule, satAfternoon), 45);

  // Minggu 10:00 WIB -> tutup (sun: null)
  const sunMorning = new Date("2026-12-20T03:00:00Z");
  assert.equal(getRemainingOpenMinutesWib(schedule, sunMorning), 0);
});

test("mengurutkan 3 ruang normal berdasarkan skor WSM (kepadatan 60%, sisa buka 25%, kursi kosong 15%)", () => {
  const quiet = makeRoom({
    id: "quiet",
    name: "Ruang Sepi",
    status: "Sepi",
    capacity: 40,
    occupancy_count: 8,
    occupancy_pct: 20,
  });
  const empty = makeRoom({
    id: "empty",
    name: "Ruang Kosong",
    status: "Kosong",
    capacity: 30,
    occupancy_count: 0,
    occupancy_pct: 0,
  });
  const busy = makeRoom({
    id: "busy",
    name: "Ruang Ramai",
    status: "Ramai",
    capacity: 50,
    occupancy_count: 35,
    occupancy_pct: 70,
  });

  const ranked = rankComparedRooms([busy, quiet, empty], THU_17_00_WIB);

  assert.deepEqual(
    ranked.map((r) => r.room.id),
    ["empty", "quiet", "busy"]
  );
  assert.deepEqual(
    ranked.map((r) => r.rank),
    [1, 2, 3]
  );
  assert.equal(ranked[0].isRecommended, true);
  assert.equal(formatCompareRankBadge(ranked[0], "id").tone, "best");
});

test("penalti hampir tutup (< 30 mnt) membuat ruang kosong yang hampir tutup kalah dari ruang ramai yang buka 3 jam lagi", () => {
  const closingSoonEmpty = makeRoom({
    id: "closing-soon",
    name: "Ruang Hampir Tutup",
    status: "Kosong",
    capacity: 20,
    occupancy_count: 0,
    occupancy_pct: 0,
    opening_hours: {
      mon_fri: { open: "08:00", close: "17:15" },
      sat: null,
      sun: null,
    },
  });
  const busyLongOpen = makeRoom({
    id: "busy-long",
    name: "Ruang Buka Lama",
    status: "Ramai",
    capacity: 40,
    occupancy_count: 24,
    occupancy_pct: 60,
    opening_hours: {
      mon_fri: { open: "08:00", close: "20:00" },
      sat: null,
      sun: null,
    },
  });

  const ranked = rankComparedRooms(
    [closingSoonEmpty, busyLongOpen],
    THU_17_00_WIB
  );

  assert.equal(ranked[0].room.id, "busy-long");
  assert.equal(ranked[1].room.id, "closing-soon");
  assert.equal(ranked[1].isClosingSoon, true);
  assert.equal(ranked[1].subScores.penalty, 35);
  assert.match(formatCompareRankReason(ranked[1], "id"), /Hampir tutup \(15 mnt lagi\)/);
  assert.match(formatCompareRankReason(ranked[1], "en"), /Closing soon \(15 min left\)/);
});

test("strict tier gating menempatkan Tidak Ada Data Terkini (Tier 2) dan Tutup (Tier 3) di bawah ruang buka (Tier 1)", () => {
  const closed = makeRoom({
    id: "closed",
    name: "Ruang Tutup",
    status: "Tutup",
    occupancy_count: null,
    occupancy_pct: null,
  });
  const stale = makeRoom({
    id: "stale",
    name: "Ruang Tanpa Data",
    status: "Tidak Ada Data Terkini",
    occupancy_count: null,
    occupancy_pct: null,
  });
  const fullOpen = makeRoom({
    id: "full",
    name: "Ruang Penuh",
    status: "Penuh",
    capacity: 20,
    occupancy_count: 19,
    occupancy_pct: 95,
  });

  const ranked = rankComparedRooms([closed, stale, fullOpen], THU_17_00_WIB);

  assert.deepEqual(
    ranked.map((r) => r.room.id),
    ["full", "stale", "closed"]
  );
  assert.deepEqual(
    ranked.map((r) => r.tier),
    [1, 2, 3]
  );
  assert.equal(ranked[1].isRecommended, false);
  assert.equal(ranked[2].isRecommended, false);
  assert.equal(formatCompareRankBadge(ranked[0], "id").tone, "warn");
  assert.equal(formatCompareRankBadge(ranked[1], "id").tone, "unavailable");
  assert.equal(formatCompareRankBadge(ranked[2], "id").tone, "unavailable");
});

test("bobot sisa kursi kosong membedakan dua ruang dengan persentase kepadatan dan jam buka sama", () => {
  const smallRoom = makeRoom({
    id: "small",
    name: "Ruang Kecil",
    status: "Sepi",
    capacity: 10,
    occupancy_count: 5, // 50% -> 5 kursi kosong
    occupancy_pct: 50,
  });
  const spaciousRoom = makeRoom({
    id: "spacious",
    name: "Ruang Lega",
    status: "Sepi",
    capacity: 40,
    occupancy_count: 20, // 50% -> 20 kursi kosong
    occupancy_pct: 50,
  });

  const ranked = rankComparedRooms([smallRoom, spaciousRoom], THU_17_00_WIB);

  assert.equal(ranked[0].room.id, "spacious");
  assert.equal(ranked[1].room.id, "small");
});

test("tie-breaker deterministik memakai urutan nama Indonesia saat semua metrik identik", () => {
  const roomB = makeRoom({ id: "b", name: "Ruang Beta" });
  const roomA = makeRoom({ id: "a", name: "Ruang Alfa" });

  const ranked = rankComparedRooms([roomB, roomA], THU_17_00_WIB);
  assert.deepEqual(
    ranked.map((r) => r.room.id),
    ["a", "b"]
  );
});

test("semua teks alasan ID/EN bersih dari karakter em-dash dan durasi terformat dengan benar", () => {
  assert.equal(formatRemainingDuration(185, "id"), "3 jam 5 mnt");
  assert.equal(formatRemainingDuration(185, "en"), "3 hr 5 min");
  assert.equal(formatRemainingDuration(120, "id"), "2 jam");
  assert.equal(formatRemainingDuration(25, "en"), "25 min");

  const samples = rankComparedRooms(
    [
      makeRoom({ id: "1", status: "Kosong", occupancy_count: 0, occupancy_pct: 0 }),
      makeRoom({ id: "2", status: "Tidak Ada Data Terkini", occupancy_count: null, occupancy_pct: null }),
      makeRoom({ id: "3", status: "Tutup", is_temporarily_closed: true, occupancy_count: null, occupancy_pct: null }),
    ],
    THU_17_00_WIB
  );

  for (const entry of samples) {
    const idReason = formatCompareRankReason(entry, "id");
    const enReason = formatCompareRankReason(entry, "en");
    assert.ok(!idReason.includes("\u2014"), `Em-dash ditemukan di alasan ID: ${idReason}`);
    assert.ok(!enReason.includes("\u2014"), `Em-dash ditemukan di alasan EN: ${enReason}`);
  }
});
