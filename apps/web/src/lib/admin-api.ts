import {
  type RawSupabaseRoomRow,
  isFastApiOnline,
  mapSupabaseRowToRoom,
  sortRoomsForStudent,
} from "./api";
import { deleteRoomPhotosFromSupabase } from "./room-photos";
import { createClient } from "./supabase/client";
import type {
  AdminOperatorSession,
  AdminRoomUpsertInput,
  Faculty,
  FacultyApiKeyCreated,
  FacultyApiKeyMasked,
  ReportCategory,
  ReportStatus,
  Room,
  RoomReport,
} from "./types";
import { trClient } from "@/lib/i18n/config";
import { isAdminDemoEnabled } from "@/lib/operator-host";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

const UI_CAMPUS_ID = "11111111-1111-4111-8111-111111111101";
const DEMO_ADMIN_EMAIL = "admin.fasilkom@ui.ac.id";
const DEMO_ADMIN_PASS = "FasilkomUI2026!";
const DEMO_BEARER_SECRET = "selat_admin_demo_2026";
const ADMIN_SESSION_STORAGE_KEY = "selat_v3_admin_demo_session";

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 3500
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

async function sha256HexBrowser(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input.trim());
  const hashBuffer = await window.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function generateBrowserFacultyKey(
  facultySlug: string
): Promise<{ plaintext: string; keyHash: string; keyMasked: string }> {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(20);
  window.crypto.getRandomValues(bytes);
  const token = Array.from(bytes)
    .map((b) => alphabet[b % alphabet.length])
    .join("");
  const plaintext = `selat_fk_${facultySlug}_${token}`;
  const keyHash = await sha256HexBrowser(plaintext);
  const keyMasked = `selat_fk_${facultySlug}_${token.slice(0, 4)}••••••••••••${token.slice(-4)}`;
  return { plaintext, keyHash, keyMasked };
}

async function resolveAdminProfileFromSupabase(
  accessToken: string,
  fallbackEmail: string
): Promise<AdminOperatorSession> {
  const supabase = createClient();
  if (!supabase) {
    throw new Error(trClient("Koneksi Supabase belum dikonfigurasi.", "Supabase connection isn't configured yet."));
  }

  const { data: adminRows, error: adminErr } = await supabase
    .from("admin_users")
    .select("id, email, full_name, faculty_id")
    .limit(1);

  if (adminErr) {
    throw new Error(trClient(`Gagal memeriksa hak akses operator: ${adminErr.message}`, `Couldn't verify operator access: ${adminErr.message}`));
  }

  if (!adminRows || adminRows.length === 0) {
    await supabase.auth.signOut();
    throw new Error(
      trClient("Akun ini tidak terdaftar sebagai Operator Fakultas di SELAT.", "This account isn't registered as a Faculty Operator on SELAT.")
    );
  }

  const adminRow = adminRows[0];
  let facRow: {
    id: string;
    campus_id?: string;
    slug: string;
    name: string;
    short_name: string;
    require_campus_login?: boolean;
  } | null = null;

  const withPrivacyQuery = await supabase
    .from("faculties")
    .select("id, campus_id, slug, name, short_name, require_campus_login")
    .eq("id", adminRow.faculty_id)
    .single();

  if (!withPrivacyQuery.error && withPrivacyQuery.data) {
    facRow = withPrivacyQuery.data;
  } else {
    const legacyQuery = await supabase
      .from("faculties")
      .select("id, campus_id, slug, name, short_name")
      .eq("id", adminRow.faculty_id)
      .single();
    if (legacyQuery.error || !legacyQuery.data) {
      throw new Error(trClient("Data unit fakultas operator tidak ditemukan.", "Couldn't find the operator's faculty unit."));
    }
    facRow = legacyQuery.data;
  }

  let campusSlug = "ui";
  let campusName = "Universitas Indonesia";
  let campusEmailDomain = "ui.ac.id";
  const campusId = facRow.campus_id ?? UI_CAMPUS_ID;

  const { data: campusRow } = await supabase
    .from("campuses")
    .select("slug, name, email_domain")
    .eq("id", campusId)
    .single();

  if (campusRow) {
    campusSlug = (campusRow.slug as string) ?? campusSlug;
    campusName = (campusRow.name as string) ?? campusName;
    campusEmailDomain = (campusRow.email_domain as string) ?? campusEmailDomain;
  }

  return {
    email: (adminRow.email || fallbackEmail).toLowerCase(),
    fullName: adminRow.full_name || "Operator Fakultas",
    faculty: {
      id: facRow.id,
      slug: facRow.slug,
      name: facRow.name,
      short_name: facRow.short_name,
      campus_id: campusId,
      campus_slug: campusSlug,
      campus_name: campusName,
      campus_email_domain: campusEmailDomain,
      require_campus_login: Boolean(facRow.require_campus_login),
      registered_room_count: 0,
    },
    bearerToken: accessToken,
    authMode: "supabase_jwt",
  };
}

export async function restoreAdminSession(): Promise<AdminOperatorSession | null> {
  const supabase = createClient();
  if (supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token && session.user?.email) {
      try {
        return await resolveAdminProfileFromSupabase(
          session.access_token,
          session.user.email
        );
      } catch {
        // Not an admin session (e.g., student OTP session active in browser)
      }
    }
  }

  if (typeof window !== "undefined") {
    if (!isAdminDemoEnabled()) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }
    const rawDemo = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (rawDemo) {
      try {
        return JSON.parse(rawDemo) as AdminOperatorSession;
      } catch {
        window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      }
    }
  }

  return null;
}

export async function signInAdminOperator(
  rawEmail: string,
  password: string
): Promise<AdminOperatorSession> {
  const email = rawEmail.trim().toLowerCase();
  if (!email || !password) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const supabase = createClient();
  if (supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (!error && data.session?.access_token) {
      const resolved = await resolveAdminProfileFromSupabase(
        data.session.access_token,
        email
      );
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      }
      return resolved;
    }
  }

  if (
    isAdminDemoEnabled() &&
    email === DEMO_ADMIN_EMAIL &&
    password === DEMO_ADMIN_PASS
  ) {
    let faculty: Faculty | null = null;

    if (await isFastApiOnline()) {
      try {
        const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/admin/me`, {
          headers: { Authorization: `Bearer ${DEMO_BEARER_SECRET}` },
        });
        if (res.ok) {
          const raw = (await res.json()) as Partial<Faculty>;
          faculty = {
            id: raw.id ?? "",
            slug: raw.slug ?? "fasilkom",
            name: raw.name ?? "Fakultas Ilmu Komputer",
            short_name: raw.short_name ?? "Fasilkom",
            campus_id: raw.campus_id ?? UI_CAMPUS_ID,
            campus_slug: raw.campus_slug ?? "ui",
            campus_name: raw.campus_name ?? "Universitas Indonesia",
            campus_email_domain: raw.campus_email_domain ?? "ui.ac.id",
            require_campus_login: Boolean(raw.require_campus_login),
            registered_room_count: Number(raw.registered_room_count ?? 0),
          };
        }
      } catch {
        // Fallback to Supabase below
      }
    }

    if (!faculty && supabase) {
      const { data: facRow } = await supabase
        .from("faculties")
        .select("id, campus_id, slug, name, short_name")
        .eq("slug", "fasilkom")
        .single();
      if (facRow) {
        faculty = {
          id: facRow.id as string,
          slug: facRow.slug as string,
          name: facRow.name as string,
          short_name: facRow.short_name as string,
          campus_id: (facRow.campus_id as string) ?? UI_CAMPUS_ID,
          campus_slug: "ui",
          campus_name: "Universitas Indonesia",
          campus_email_domain: "ui.ac.id",
          require_campus_login: false,
          registered_room_count: 0,
        };
      }
    }

    if (faculty) {
      const demoSession: AdminOperatorSession = {
        email: DEMO_ADMIN_EMAIL,
        fullName: "Operator Fasilitas Fasilkom UI",
        faculty,
        bearerToken: DEMO_BEARER_SECRET,
        authMode: "demo_token",
      };
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          ADMIN_SESSION_STORAGE_KEY,
          JSON.stringify(demoSession)
        );
      }
      return demoSession;
    }
  }

  throw new Error("INVALID_CREDENTIALS");
}

export async function signOutAdminOperator(): Promise<void> {
  const supabase = createClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  }
}

export async function fetchAdminDashboardData(
  admin: AdminOperatorSession
): Promise<{
  rooms: Room[];
  apiKeys: FacultyApiKeyMasked[];
  reports: RoomReport[];
}> {
  const authHeaders = {
    Authorization: `Bearer ${admin.bearerToken}`,
  };

  if (await isFastApiOnline()) {
    try {
      const [roomsRes, keysRes, reportsRes] = await Promise.all([
        fetchWithTimeout(`${API_BASE_URL}/api/v1/admin/rooms`, {
          headers: authHeaders,
        }),
        fetchWithTimeout(`${API_BASE_URL}/api/v1/admin/api-keys`, {
          headers: authHeaders,
        }),
        fetchWithTimeout(`${API_BASE_URL}/api/v1/admin/reports`, {
          headers: authHeaders,
        }),
      ]);

      if (roomsRes.ok && keysRes.ok && reportsRes.ok) {
        const roomsData = (await roomsRes.json()) as { rooms: Room[] };
        const apiKeys = (await keysRes.json()) as FacultyApiKeyMasked[];
        const reports = (await reportsRes.json()) as RoomReport[];
        return {
          rooms: sortRoomsForStudent(
            roomsData.rooms.map((r) => ({
              ...r,
              photo_urls: Array.isArray(r.photo_urls)
                ? r.photo_urls.slice(0, 3)
                : [],
              publication_status: r.publication_status ?? "published",
            }))
          ),
          apiKeys,
          reports,
        };
      }
    } catch {
      // Fallback to direct Supabase RLS queries when FastAPI is offline
    }
  }

  const supabase = createClient();
  if (!supabase) {
    throw new Error(
      trClient("Server API belum aktif. Jalankan npm run dev:api di terminal Anda.", "The API server isn't running. Run npm run dev:api in your terminal.")
    );
  }

  const [roomsQuery, keysQuery, reportsQuery] = await Promise.all([
    supabase
      .from("rooms")
      .select(
        "id, faculty_id, name, building_location, capacity, opening_hours, is_temporarily_closed, allowed_roles, access_method, access_note, facilities, photo_urls, publication_status, is_paired, agent_instance_id, agent_version, camera_health, last_occupancy_count, last_captured_at"
      )
      .eq("faculty_id", admin.faculty.id),
    supabase
      .from("faculty_api_keys")
      .select(
        "id, faculty_id, label, key_masked, is_active, created_at, last_used_at"
      )
      .eq("faculty_id", admin.faculty.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("room_reports")
      .select(
        "id, room_id, faculty_id, category, note, reporter_email, status, admin_note, created_at"
      )
      .eq("faculty_id", admin.faculty.id)
      .order("created_at", { ascending: false }),
  ]);

  if (roomsQuery.error) {
    throw new Error(trClient(`Gagal memuat ruang fakultas: ${roomsQuery.error.message}`, `Couldn't load faculty rooms: ${roomsQuery.error.message}`));
  }

  const facultyMap = new Map<string, Faculty>([
    [admin.faculty.id, admin.faculty],
  ]);
  const now = new Date();
  const rooms = sortRoomsForStudent(
    (roomsQuery.data ?? []).map((row) =>
      mapSupabaseRowToRoom(row as RawSupabaseRoomRow, facultyMap, now)
    )
  );
  const roomNameMap = new Map(rooms.map((r) => [r.id, r.name]));

  const apiKeys: FacultyApiKeyMasked[] = (keysQuery.data ?? []).map((k) => ({
    id: k.id as string,
    faculty_id: k.faculty_id as string,
    label: k.label as string,
    key_masked: k.key_masked as string,
    is_active: Boolean(k.is_active),
    created_at: k.created_at as string,
    last_used_at: (k.last_used_at as string | null) ?? null,
  }));

  const reports: RoomReport[] = (reportsQuery.data ?? []).map((rep) => ({
    id: rep.id as string,
    room_id: rep.room_id as string,
    room_name: roomNameMap.get(rep.room_id as string) ?? "Ruang Fakultas",
    faculty_id: rep.faculty_id as string,
    faculty_short_name: admin.faculty.short_name,
    category: rep.category as ReportCategory,
    note: (rep.note as string | null) ?? null,
    reporter_email: (rep.reporter_email as string | null) ?? null,
    status: rep.status as ReportStatus,
    admin_note: (rep.admin_note as string | null) ?? null,
    created_at: rep.created_at as string,
  }));

  return { rooms, apiKeys, reports };
}

export async function createAdminRoom(
  admin: AdminOperatorSession,
  input: AdminRoomUpsertInput
): Promise<Room> {
  if (await isFastApiOnline()) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/admin/rooms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.bearerToken}`,
        },
        body: JSON.stringify(input),
      });
      if (res.ok) {
        return (await res.json()) as Room;
      }
    } catch {
      // Direct Supabase RLS fallback
    }
  }

  const supabase = createClient();
  if (!supabase || admin.authMode !== "supabase_jwt") {
    throw new Error(
      trClient("Gagal menambah ruang. Pastikan npm run dev:api berjalan atau jalankan migrasi 003_seed_admin_auth_user.sql.", "Couldn't add the room. Make sure npm run dev:api is running, or run the 003_seed_admin_auth_user.sql migration.")
    );
  }

  const { data, error } = await supabase
    .from("rooms")
    .insert({
      campus_id: admin.faculty.campus_id || UI_CAMPUS_ID,
      faculty_id: admin.faculty.id,
      name: input.name.trim(),
      building_location: input.building_location.trim(),
      capacity: input.capacity,
      opening_hours: input.opening_hours,
      is_temporarily_closed: input.is_temporarily_closed,
      allowed_roles: input.allowed_roles,
      access_method: input.access_method.trim(),
      access_note: input.access_note?.trim() || null,
      facilities: input.facilities,
      photo_urls: (input.photo_urls ?? []).slice(0, 3),
      publication_status: input.publication_status ?? "draft",
      smoothing_enabled: Boolean(input.smoothing_enabled),
      is_paired: false,
      camera_health: "unknown",
      created_via: "admin_web",
    })
    .select(
      "id, faculty_id, name, building_location, capacity, opening_hours, is_temporarily_closed, allowed_roles, access_method, access_note, facilities, photo_urls, publication_status, is_paired, agent_instance_id, agent_version, camera_health, last_occupancy_count, last_captured_at"
    )
    .single();

  if (error || !data) {
    throw new Error(trClient(`Gagal menyimpan ruang baru: ${error?.message ?? ""}`, `Couldn't save the new room: ${error?.message ?? ""}`));
  }

  const facultyMap = new Map<string, Faculty>([
    [admin.faculty.id, admin.faculty],
  ]);
  return mapSupabaseRowToRoom(data as RawSupabaseRoomRow, facultyMap);
}

export async function updateAdminRoom(
  admin: AdminOperatorSession,
  roomId: string,
  patch: Partial<AdminRoomUpsertInput>
): Promise<Room> {
  if (await isFastApiOnline()) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/admin/rooms/${roomId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin.bearerToken}`,
          },
          body: JSON.stringify(patch),
        }
      );
      if (res.ok) {
        return (await res.json()) as Room;
      }
    } catch {
      // Direct Supabase RLS fallback
    }
  }

  const supabase = createClient();
  if (!supabase || admin.authMode !== "supabase_jwt") {
    throw new Error(
      trClient("Gagal memperbarui ruang. Pastikan npm run dev:api berjalan atau jalankan migrasi 003_seed_admin_auth_user.sql.", "Couldn't update the room. Make sure npm run dev:api is running, or run the 003_seed_admin_auth_user.sql migration.")
    );
  }

  const { data, error } = await supabase
    .from("rooms")
    .update(patch)
    .eq("id", roomId)
    .eq("faculty_id", admin.faculty.id)
    .select(
      "id, faculty_id, name, building_location, capacity, opening_hours, is_temporarily_closed, allowed_roles, access_method, access_note, facilities, photo_urls, publication_status, is_paired, agent_instance_id, agent_version, camera_health, last_occupancy_count, last_captured_at"
    )
    .single();

  if (error || !data) {
    throw new Error(trClient(`Gagal mengubah ruang: ${error?.message ?? ""}`, `Couldn't update the room: ${error?.message ?? ""}`));
  }

  const facultyMap = new Map<string, Faculty>([
    [admin.faculty.id, admin.faculty],
  ]);
  return mapSupabaseRowToRoom(data as RawSupabaseRoomRow, facultyMap);
}

export async function deleteAdminRoom(
  admin: AdminOperatorSession,
  roomId: string,
  photoUrls: string[] = []
): Promise<void> {
  if (await isFastApiOnline()) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/admin/rooms/${roomId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${admin.bearerToken}` },
        }
      );
      if (res.ok || res.status === 204) {
        if (photoUrls.length > 0 && admin.authMode === "supabase_jwt") {
          await deleteRoomPhotosFromSupabase(photoUrls);
        }
        return;
      }
    } catch {
      // Direct Supabase RLS fallback
    }
  }

  const supabase = createClient();
  if (!supabase || admin.authMode !== "supabase_jwt") {
    throw new Error(
      trClient("Gagal menghapus ruang. Pastikan npm run dev:api berjalan atau jalankan migrasi 003_seed_admin_auth_user.sql.", "Couldn't delete the room. Make sure npm run dev:api is running, or run the 003_seed_admin_auth_user.sql migration.")
    );
  }

  const { error } = await supabase
    .from("rooms")
    .delete()
    .eq("id", roomId)
    .eq("faculty_id", admin.faculty.id);

  if (error) {
    throw new Error(trClient(`Gagal menghapus ruang: ${error.message}`, `Couldn't delete the room: ${error.message}`));
  }

  if (photoUrls.length > 0) {
    await deleteRoomPhotosFromSupabase(photoUrls);
  }
}

export async function rotateFacultyApiKey(
  admin: AdminOperatorSession,
  label = "Kunci Utama Edge Agent"
): Promise<FacultyApiKeyCreated> {
  if (await isFastApiOnline()) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/admin/api-keys/rotate?label=${encodeURIComponent(label)}&revoke_previous=true`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${admin.bearerToken}` },
        }
      );
      if (res.ok) {
        return (await res.json()) as FacultyApiKeyCreated;
      }
    } catch {
      // Direct Supabase RLS fallback using WebCrypto SHA-256
    }
  }

  const supabase = createClient();
  if (!supabase || admin.authMode !== "supabase_jwt") {
    throw new Error(
      trClient("Gagal membuat kunci API baru. Pastikan npm run dev:api berjalan atau jalankan migrasi 003_seed_admin_auth_user.sql.", "Couldn't create a new API key. Make sure npm run dev:api is running, or run the 003_seed_admin_auth_user.sql migration.")
    );
  }

  const { plaintext, keyHash, keyMasked } = await generateBrowserFacultyKey(
    admin.faculty.slug
  );
  const nowIso = new Date().toISOString();

  await supabase
    .from("faculty_api_keys")
    .update({ is_active: false, revoked_at: nowIso })
    .eq("faculty_id", admin.faculty.id)
    .eq("is_active", true);

  const { data, error } = await supabase
    .from("faculty_api_keys")
    .insert({
      faculty_id: admin.faculty.id,
      label,
      key_hash: keyHash,
      key_masked: keyMasked,
      is_active: true,
    })
    .select("id, created_at")
    .single();

  if (error || !data) {
    throw new Error(trClient(`Gagal menyimpan kunci API fakultas: ${error?.message ?? ""}`, `Couldn't save the faculty API key: ${error?.message ?? ""}`));
  }

  return {
    id: data.id as string,
    faculty_id: admin.faculty.id,
    faculty_short_name: admin.faculty.short_name,
    label,
    plaintext_key: plaintext,
    key_masked: keyMasked,
    created_at: data.created_at as string,
  };
}

export async function updateAdminReportStatus(
  admin: AdminOperatorSession,
  reportId: string,
  status: ReportStatus,
  adminNote?: string | null
): Promise<RoomReport> {
  if (await isFastApiOnline()) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/admin/reports/${reportId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin.bearerToken}`,
          },
          body: JSON.stringify({
            status,
            admin_note: adminNote?.trim() || null,
          }),
        }
      );
      if (res.ok) {
        return (await res.json()) as RoomReport;
      }
    } catch {
      // Direct Supabase RLS fallback
    }
  }

  const supabase = createClient();
  if (!supabase || admin.authMode !== "supabase_jwt") {
    throw new Error(
      trClient("Gagal memperbarui laporan. Pastikan npm run dev:api berjalan atau jalankan migrasi 003_seed_admin_auth_user.sql.", "Couldn't update the report. Make sure npm run dev:api is running, or run the 003_seed_admin_auth_user.sql migration.")
    );
  }

  const { data, error } = await supabase
    .from("room_reports")
    .update({
      status,
      admin_note: adminNote?.trim() || null,
    })
    .eq("id", reportId)
    .eq("faculty_id", admin.faculty.id)
    .select(
      "id, room_id, faculty_id, category, note, reporter_email, status, admin_note, created_at"
    )
    .single();

  if (error || !data) {
    throw new Error(trClient(`Gagal menyimpan status laporan: ${error?.message ?? ""}`, `Couldn't save the report status: ${error?.message ?? ""}`));
  }

  return {
    id: data.id as string,
    room_id: data.room_id as string,
    room_name: "Ruang Fakultas",
    faculty_id: data.faculty_id as string,
    faculty_short_name: admin.faculty.short_name,
    category: data.category as ReportCategory,
    note: (data.note as string | null) ?? null,
    reporter_email: (data.reporter_email as string | null) ?? null,
    status: data.status as ReportStatus,
    admin_note: (data.admin_note as string | null) ?? null,
    created_at: data.created_at as string,
  };
}

export async function updateFacultyPrivacy(
  admin: AdminOperatorSession,
  requireCampusLogin: boolean
): Promise<{ require_campus_login: boolean }> {
  if (await isFastApiOnline()) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/admin/privacy`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin.bearerToken}`,
          },
          body: JSON.stringify({
            require_campus_login: requireCampusLogin,
          }),
        }
      );
      if (res.ok) {
        return (await res.json()) as { require_campus_login: boolean };
      }
    } catch {
      // Fallback to direct Supabase RLS below
    }
  }

  const supabase = createClient();
  if (!supabase || admin.authMode !== "supabase_jwt") {
    throw new Error(
      trClient("Pengaturan privasi membutuhkan sesi JWT Admin Supabase aktif. Jalankan migrasi 003 dan 006 di Supabase SQL Editor.", "Privacy settings need an active Supabase admin JWT session. Run migrations 003 and 006 in the Supabase SQL Editor.")
    );
  }

  const { data, error } = await supabase
    .from("faculties")
    .update({ require_campus_login: requireCampusLogin })
    .eq("id", admin.faculty.id)
    .select("require_campus_login")
    .single();

  if (error) {
    if (error.message.toLowerCase().includes("require_campus_login")) {
      throw new Error(
        trClient("Kolom privasi belum ada di database. Jalankan file supabase/migrations/006_multi_campus_faculty_privacy.sql di Supabase SQL Editor terlebih dahulu.", "The privacy column doesn't exist in the database yet. Run supabase/migrations/006_multi_campus_faculty_privacy.sql in the Supabase SQL Editor first.")
      );
    }
    throw new Error(trClient(`Gagal menyimpan pengaturan privasi: ${error.message}`, `Couldn't save privacy settings: ${error.message}`));
  }

  return {
    require_campus_login: Boolean(data?.require_campus_login ?? requireCampusLogin),
  };
}

export const DEMO_ADMIN_CREDENTIALS = {
  email: DEMO_ADMIN_EMAIL,
  password: DEMO_ADMIN_PASS,
} as const;
