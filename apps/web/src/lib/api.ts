import { createClient } from "./supabase/client";
import {
  STATUS_SORT_ORDER,
  computeRoomsSummary,
  evaluateRoomState,
} from "./status-engine";
import type {
  CameraHealth,
  Campus,
  CreateReportInput,
  Faculty,
  OpeningHoursMap,
  PublicationStatus,
  Room,
  RoomAccessGate,
  RoomsListPayload,
} from "./types";
import { trClient } from "@/lib/i18n/config";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

const DEFAULT_CAMPUS_ID = "11111111-1111-4111-8111-111111111101";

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
  campus_id?: string;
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
  photo_urls?: string[] | null;
  publication_status?: PublicationStatus | null;
  is_paired: boolean;
  agent_instance_id: string | null;
  agent_version: string | null;
  camera_health: CameraHealth | null;
  last_occupancy_count: number | null;
  last_captured_at: string | null;
}

interface DirectoryRpcRow {
  campus_id: string;
  campus_slug: string;
  campus_name: string;
  email_domain: string;
  faculty_id: string | null;
  faculty_slug: string | null;
  faculty_name: string | null;
  faculty_short_name: string | null;
  require_campus_login: boolean | null;
  room_count: number | null;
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
    campus_id: row.campus_id ?? faculty?.campus_id ?? DEFAULT_CAMPUS_ID,
    campus_slug: faculty?.campus_slug ?? "ui",
    campus_name: faculty?.campus_name ?? "Universitas Indonesia",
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
      : ["Mahasiswa Kampus"],
    access_method: row.access_method || "Tap KTM di gerbang pintu masuk",
    access_note: row.access_note ?? null,
    facilities: row.facilities ?? [],
    photo_urls: Array.isArray(row.photo_urls)
      ? row.photo_urls
          .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
          .slice(0, 3)
      : [],
    publication_status:
      row.publication_status === "draft" ||
      row.publication_status === "configured" ||
      row.publication_status === "published"
        ? row.publication_status
        : "published",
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
  campuses: Campus[];
  faculties: Faculty[];
  roomsPayload: RoomsListPayload;
}> {
  const supabase = createClient();

  // Prefer direct Supabase client so per-faculty PostgreSQL RLS evaluates with caller's Auth JWT
  if (supabase) {
    const [rpcDirQuery, roomQuery] = await Promise.all([
      supabase.rpc("get_public_campus_directory"),
      supabase
        .from("rooms")
        .select(
          "id, campus_id, faculty_id, name, building_location, capacity, opening_hours, is_temporarily_closed, allowed_roles, access_method, access_note, facilities, photo_urls, publication_status, is_paired, agent_instance_id, agent_version, camera_health, last_occupancy_count, last_captured_at"
        )
        .eq("publication_status", "published"),
    ]);

    if (roomQuery.error) {
      throw new Error(trClient(`Gagal memuat data ruang: ${roomQuery.error.message}`, `Couldn't load room data: ${roomQuery.error.message}`));
    }

    const campusesMap = new Map<string, Campus>();
    let faculties: Faculty[] = [];

    if (!rpcDirQuery.error && Array.isArray(rpcDirQuery.data)) {
      const rows = rpcDirQuery.data as DirectoryRpcRow[];
      for (const row of rows) {
        if (!campusesMap.has(row.campus_id)) {
          campusesMap.set(row.campus_id, {
            id: row.campus_id,
            slug: row.campus_slug,
            name: row.campus_name,
            email_domain: row.email_domain,
          });
        }
        if (row.faculty_id && row.faculty_slug && row.faculty_name) {
          faculties.push({
            id: row.faculty_id,
            slug: row.faculty_slug,
            name: row.faculty_name,
            short_name: row.faculty_short_name ?? row.faculty_name,
            campus_id: row.campus_id,
            campus_slug: row.campus_slug,
            campus_name: row.campus_name,
            campus_email_domain: row.email_domain,
            require_campus_login: Boolean(row.require_campus_login),
            registered_room_count: Number(row.room_count ?? 0),
          });
        }
      }
    } else {
      // Fallback when migration 006 has not yet been applied in Supabase Cloud
      const [campusQuery, facQuery] = await Promise.all([
        supabase
          .from("campuses")
          .select("id, slug, name, email_domain")
          .order("name", { ascending: true }),
        supabase
          .from("faculties")
          .select("id, campus_id, slug, name, short_name")
          .order("name", { ascending: true }),
      ]);

      if (facQuery.error) {
        throw new Error(
          trClient(`Gagal memuat daftar fakultas: ${facQuery.error.message}`, `Couldn't load the faculty list: ${facQuery.error.message}`)
        );
      }

      const campusList: Campus[] = (campusQuery.data ?? []).map((c) => ({
        id: c.id as string,
        slug: c.slug as string,
        name: c.name as string,
        email_domain: c.email_domain as string,
      }));
      for (const c of campusList) {
        campusesMap.set(c.id, c);
      }

      const roomCountsByFaculty = new Map<string, number>();
      for (const r of roomQuery.data ?? []) {
        const fid = r.faculty_id as string;
        roomCountsByFaculty.set(fid, (roomCountsByFaculty.get(fid) ?? 0) + 1);
      }

      faculties = (facQuery.data ?? []).map((f) => {
        const campus = campusesMap.get(f.campus_id as string);
        return {
          id: f.id as string,
          slug: f.slug as string,
          name: f.name as string,
          short_name: f.short_name as string,
          campus_id: (f.campus_id as string) ?? DEFAULT_CAMPUS_ID,
          campus_slug: campus?.slug ?? "ui",
          campus_name: campus?.name ?? "Universitas Indonesia",
          campus_email_domain: campus?.email_domain ?? "ui.ac.id",
          require_campus_login: false,
          registered_room_count: roomCountsByFaculty.get(f.id as string) ?? 0,
        };
      });
    }

    const preferredOrder: Record<string, number> = {
      ui: 0,
      ipb: 1,
      itpln: 2,
    };
    const campuses = Array.from(campusesMap.values()).sort((a, b) => {
      const rankA = preferredOrder[a.slug.toLowerCase()] ?? 99;
      const rankB = preferredOrder[b.slug.toLowerCase()] ?? 99;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name, "id");
    });
    const facultyMap = new Map(faculties.map((f) => [f.id, f]));
    const now = new Date();
    const mappedRooms = sortRoomsForStudent(
      (roomQuery.data ?? []).map((row) =>
        mapSupabaseRowToRoom(row as RawSupabaseRoomRow, facultyMap, now)
      )
    );

    return {
      campuses,
      faculties,
      roomsPayload: {
        campus_name: campuses[0]?.name ?? "Universitas Indonesia",
        total_rooms: mappedRooms.length,
        summary: computeRoomsSummary(mappedRooms),
        rooms: mappedRooms,
        source: "supabase",
      },
    };
  }

  // Fallback to local FastAPI when Supabase env vars are absent
  if (await isFastApiOnline()) {
    try {
      const [facRes, roomsRes] = await Promise.all([
        fetchWithTimeout(`${API_BASE_URL}/api/v1/faculties`),
        fetchWithTimeout(`${API_BASE_URL}/api/v1/rooms`),
      ]);

      if (facRes.ok && roomsRes.ok) {
        const rawFaculties = (await facRes.json()) as Partial<Faculty>[];
        const faculties: Faculty[] = rawFaculties.map((f) => ({
          id: f.id ?? "",
          slug: f.slug ?? "",
          name: f.name ?? "",
          short_name: f.short_name ?? "",
          campus_id: f.campus_id ?? DEFAULT_CAMPUS_ID,
          campus_slug: f.campus_slug ?? "ui",
          campus_name: f.campus_name ?? "Universitas Indonesia",
          campus_email_domain: f.campus_email_domain ?? "ui.ac.id",
          require_campus_login: Boolean(f.require_campus_login),
          registered_room_count: Number(f.registered_room_count ?? 0),
        }));
        const rawPayload = (await roomsRes.json()) as Omit<
          RoomsListPayload,
          "source"
        >;
        const sortedRooms = sortRoomsForStudent(
          rawPayload.rooms
            .filter((r) => (r.publication_status ?? "published") === "published")
            .map((r) => ({
              ...r,
              campus_id: r.campus_id ?? DEFAULT_CAMPUS_ID,
              campus_slug: r.campus_slug ?? "ui",
              campus_name: r.campus_name ?? "Universitas Indonesia",
              photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls.slice(0, 3) : [],
              publication_status: r.publication_status ?? "published",
            }))
        );
        const campuses: Campus[] = [
          {
            id: DEFAULT_CAMPUS_ID,
            slug: "ui",
            name: rawPayload.campus_name || "Universitas Indonesia",
            email_domain: "ui.ac.id",
          },
        ];
        return {
          campuses,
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

  throw new Error(
    trClient("Konfigurasi koneksi belum ditemukan. Periksa variabel lingkungan Supabase atau jalankan server API.", "Connection settings not found. Check the Supabase environment variables or start the API server.")
  );
}

export async function fetchRoomAccessGate(
  roomId: string
): Promise<RoomAccessGate | null> {
  const supabase = createClient();
  if (!supabase || !roomId) return null;

  const { data, error } = await supabase.rpc("get_room_access_gate", {
    p_room_id: roomId,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    return null;
  }

  const row = data[0] as RoomAccessGate;
  return {
    exists_in_db: Boolean(row.exists_in_db),
    campus_slug: row.campus_slug,
    campus_name: row.campus_name,
    email_domain: row.email_domain,
    faculty_id: row.faculty_id,
    faculty_name: row.faculty_name,
    faculty_short_name: row.faculty_short_name,
    require_campus_login: Boolean(row.require_campus_login),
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
    throw new Error(trClient("Koneksi penyimpanan laporan belum tersedia.", "Report storage isn't available yet."));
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
    throw new Error(trClient(`Laporan gagal dikirim: ${error.message}`, `Couldn't send the report: ${error.message}`));
  }
}
