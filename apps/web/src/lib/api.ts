import { createClient } from "./supabase/client";
import {
  STATUS_SORT_ORDER,
  computeRoomsSummary,
  evaluateRoomState,
} from "./status-engine";
import type {
  CameraHealth,
  CreateReportInput,
  Faculty,
  OpeningHoursMap,
  Room,
  RoomsListPayload,
} from "./types";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

let cachedFastApiStatus: { online: boolean; checkedAt: number } | null = null;

export async function isFastApiOnline(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const now = Date.now();
  if (cachedFastApiStatus && now - cachedFastApiStatus.checkedAt < 20_000) {
    return cachedFastApiStatus.online;
  }
  try {
    const res = await fetch("/api/backend-probe", { cache: "no-store" });
    const data = (await res.json()) as { online?: boolean };
    const online = Boolean(data.online);
    cachedFastApiStatus = { online, checkedAt: now };
    return online;
  } catch {
    cachedFastApiStatus = { online: false, checkedAt: now };
    return false;
  }
}

export interface RawSupabaseRoomRow {
  id: string;
  faculty_id: string;
  name: string;
  building_location: string;
  capacity: number;
  opening_hours: OpeningHoursMap | null;
  is_temporarily_closed: boolean;
  allowed_roles: string[] | null;
  access_method: string | null;
  access_note: string | null;
  facilities: string[] | null;
  is_paired: boolean;
  agent_instance_id: string | null;
  agent_version: string | null;
  camera_health: CameraHealth | null;
  last_occupancy_count: number | null;
  last_captured_at: string | null;
}

export function mapSupabaseRowToRoom(
  row: RawSupabaseRoomRow,
  facultyMap: Map<string, Faculty>,
  now: Date = new Date()
): Room {
  const faculty = facultyMap.get(row.faculty_id);
  const openingHours: OpeningHoursMap = row.opening_hours ?? {
    mon_fri: { open: "08:00", close: "20:00" },
    sat: { open: "08:00", close: "16:00" },
    sun: null,
  };

  const evaluated = evaluateRoomState({
    capacity: row.capacity,
    opening_hours: openingHours,
    is_temporarily_closed: Boolean(row.is_temporarily_closed),
    is_paired: Boolean(row.is_paired),
    last_occupancy_count:
      typeof row.last_occupancy_count === "number"
        ? row.last_occupancy_count
        : null,
    last_captured_at: row.last_captured_at,
    now,
  });

  return {
    id: row.id,
    name: row.name,
    faculty_id: row.faculty_id,
    faculty_slug: faculty?.slug ?? "ui",
    faculty_name: faculty?.name ?? "Universitas Indonesia",
    faculty_short_name: faculty?.short_name ?? "UI",
    building_location: row.building_location,
    capacity: row.capacity,
    status: evaluated.status,
    occupancy_count: evaluated.occupancy_count,
    occupancy_pct: evaluated.occupancy_pct,
    connection_status: evaluated.connection_status,
    connection_label: evaluated.connection_label,
    is_paired: Boolean(row.is_paired),
    agent_instance_id: row.agent_instance_id ?? null,
    agent_version: row.agent_version ?? null,
    camera_health: row.camera_health ?? "unknown",
    last_occupancy_count:
      typeof row.last_occupancy_count === "number"
        ? row.last_occupancy_count
        : null,
    last_captured_at: row.last_captured_at ?? null,
    minutes_since_update: evaluated.minutes_since_update,
    today_hours_label: evaluated.today_hours_label,
    opening_hours: openingHours,
    is_temporarily_closed: Boolean(row.is_temporarily_closed),
    allowed_roles: row.allowed_roles?.length
      ? row.allowed_roles
      : ["Mahasiswa UI"],
    access_method: row.access_method || "Tap KTM di gerbang pintu masuk",
    access_note: row.access_note ?? null,
    facilities: row.facilities ?? [],
  };
}

export function sortRoomsForStudent(rooms: Room[]): Room[] {
  return [...rooms].sort((a, b) => {
    const statusDiff =
      (STATUS_SORT_ORDER[a.status] ?? 99) - (STATUS_SORT_ORDER[b.status] ?? 99);
    if (statusDiff !== 0) return statusDiff;

    const pctA = a.occupancy_pct ?? 999;
    const pctB = b.occupancy_pct ?? 999;
    if (pctA !== pctB) return pctA - pctB;

    return a.name.localeCompare(b.name, "id");
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 2800
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPortalData(): Promise<{
  faculties: Faculty[];
  roomsPayload: RoomsListPayload;
}> {
  if (await isFastApiOnline()) {
    try {
      const [facRes, roomsRes] = await Promise.all([
        fetchWithTimeout(`${API_BASE_URL}/api/v1/faculties`),
        fetchWithTimeout(`${API_BASE_URL}/api/v1/rooms`),
      ]);

      if (facRes.ok && roomsRes.ok) {
        const faculties = (await facRes.json()) as Faculty[];
        const rawPayload = (await roomsRes.json()) as Omit<
          RoomsListPayload,
          "source"
        >;
        const sortedRooms = sortRoomsForStudent(rawPayload.rooms);
        return {
          faculties,
          roomsPayload: {
            campus_name: rawPayload.campus_name || "Universitas Indonesia",
            total_rooms: sortedRooms.length,
            summary: computeRoomsSummary(sortedRooms),
            rooms: sortedRooms,
            source: "fastapi",
          },
        };
      }
    } catch {
      cachedFastApiStatus = { online: false, checkedAt: Date.now() };
    }
  }

  const supabase = createClient();
  if (!supabase) {
    throw new Error(
      "Konfigurasi koneksi belum ditemukan. Periksa variabel lingkungan Supabase atau jalankan server API."
    );
  }

  const [facQuery, roomQuery] = await Promise.all([
    supabase
      .from("faculties")
      .select("id, slug, name, short_name")
      .order("short_name", { ascending: true }),
    supabase
      .from("rooms")
      .select(
        "id, faculty_id, name, building_location, capacity, opening_hours, is_temporarily_closed, allowed_roles, access_method, access_note, facilities, is_paired, agent_instance_id, agent_version, camera_health, last_occupancy_count, last_captured_at"
      ),
  ]);

  if (facQuery.error) {
    throw new Error(`Gagal memuat daftar fakultas: ${facQuery.error.message}`);
  }
  if (roomQuery.error) {
    throw new Error(`Gagal memuat data ruang: ${roomQuery.error.message}`);
  }

  const faculties: Faculty[] = (facQuery.data ?? []).map((f) => ({
    id: f.id,
    slug: f.slug,
    name: f.name,
    short_name: f.short_name,
    campus_name: "Universitas Indonesia",
  }));

  const facultyMap = new Map(faculties.map((f) => [f.id, f]));
  const now = new Date();
  const mappedRooms = sortRoomsForStudent(
    (roomQuery.data ?? []).map((row) =>
      mapSupabaseRowToRoom(row as RawSupabaseRoomRow, facultyMap, now)
    )
  );

  return {
    faculties,
    roomsPayload: {
      campus_name: "Universitas Indonesia",
      total_rooms: mappedRooms.length,
      summary: computeRoomsSummary(mappedRooms),
      rooms: mappedRooms,
      source: "supabase",
    },
  };
}

export async function submitRoomConditionReport(
  input: CreateReportInput
): Promise<void> {
  const trimmedNote = input.note?.trim() || null;

  if (await isFastApiOnline()) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/reports`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            room_id: input.room_id,
            category: input.category,
            note: trimmedNote,
            reporter_email: input.reporter_email ?? null,
          }),
        },
        3200
      );

      if (res.ok) {
        return;
      }
    } catch {
      cachedFastApiStatus = { online: false, checkedAt: Date.now() };
    }
  }

  const supabase = createClient();
  if (!supabase) {
    throw new Error("Koneksi penyimpanan laporan belum tersedia.");
  }

  const payload: Record<string, unknown> = {
    room_id: input.room_id,
    faculty_id: input.faculty_id,
    category: input.category,
    note: trimmedNote,
    reporter_email: input.reporter_email ?? null,
  };

  if (input.reporter_user_id && !input.reporter_user_id.startsWith("demo-")) {
    payload.reporter_user_id = input.reporter_user_id;
  }

  const { error } = await supabase.from("room_reports").insert(payload);
  if (error) {
    throw new Error(`Laporan gagal dikirim: ${error.message}`);
  }
}
