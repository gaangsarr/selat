export type RoomStatus =
  | "Tutup"
  | "Tidak Ada Data Terkini"
  | "Kosong"
  | "Sepi"
  | "Ramai"
  | "Penuh";

export type ConnectionStatus =
  | "belum_terhubung"
  | "terhubung"
  | "tidur_terjadwal"
  | "terputus";

export type CameraHealth = "ok" | "degraded" | "error" | "unknown";

export type PublicationStatus = "draft" | "configured" | "published";
export type AdminEditablePublicationStatus = "draft" | "published";

export type ReportCategory =
  | "Jumlah orang berbeda jauh"
  | "Ruang tutup padahal tertulis buka"
  | "Fasilitas tidak berfungsi"
  | "Lainnya";

export const REPORT_CATEGORIES: ReportCategory[] = [
  "Jumlah orang berbeda jauh",
  "Ruang tutup padahal tertulis buka",
  "Fasilitas tidak berfungsi",
  "Lainnya",
];

export interface OpeningHoursSlot {
  open: string;
  close: string;
}

export interface OpeningHoursMap {
  mon_fri?: OpeningHoursSlot | null;
  sat?: OpeningHoursSlot | null;
  sun?: OpeningHoursSlot | null;
  [key: string]: OpeningHoursSlot | null | undefined;
}

export interface Campus {
  id: string;
  slug: string;
  name: string;
  email_domain: string;
}

export interface Faculty {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  campus_id: string;
  campus_slug: string;
  campus_name: string;
  campus_email_domain: string;
  require_campus_login: boolean;
  registered_room_count: number;
}

export interface RoomAccessGate {
  exists_in_db: boolean;
  campus_slug: string;
  campus_name: string;
  email_domain: string;
  faculty_id: string;
  faculty_name: string;
  faculty_short_name: string;
  require_campus_login: boolean;
}

export interface Room {
  id: string;
  name: string;
  campus_id: string;
  campus_slug: string;
  campus_name: string;
  faculty_id: string;
  faculty_slug: string;
  faculty_name: string;
  faculty_short_name: string;
  building_location: string;
  capacity: number;
  status: RoomStatus;
  occupancy_count: number | null;
  occupancy_pct: number | null;
  connection_status: ConnectionStatus;
  connection_label: string;
  is_paired: boolean;
  agent_instance_id: string | null;
  agent_version: string | null;
  camera_health: CameraHealth;
  last_occupancy_count?: number | null;
  last_captured_at: string | null;
  minutes_since_update: number | null;
  today_hours_label: string | null;
  opening_hours: OpeningHoursMap;
  is_temporarily_closed: boolean;
  allowed_roles: string[];
  access_method: string;
  access_note: string | null;
  facilities: string[];
  photo_urls: string[];
  publication_status: PublicationStatus;
}

export interface RoomsSummary {
  sepi_atau_kosong: number;
  ramai_atau_penuh: number;
  tutup_atau_tanpa_data: number;
}

export interface RoomsListPayload {
  campus_name: string;
  total_rooms: number;
  summary: RoomsSummary;
  rooms: Room[];
  source: "fastapi" | "supabase";
}

export interface CreateReportInput {
  room_id: string;
  faculty_id: string;
  category: ReportCategory;
  note?: string;
  reporter_email?: string | null;
  reporter_user_id?: string | null;
}

export type SessionMode = "unauthenticated" | "guest" | "student";

export interface StudentSession {
  mode: SessionMode;
  email: string | null;
  displayName: string | null;
  userId: string | null;
  isDemoAccount: boolean;
}

export type ReportStatus = "baru" | "diproses" | "selesai";

export interface RoomReport {
  id: string;
  room_id: string;
  room_name: string;
  faculty_id: string;
  faculty_short_name: string;
  category: ReportCategory;
  note: string | null;
  reporter_email: string | null;
  status: ReportStatus;
  admin_note: string | null;
  created_at: string;
}

export interface FacultyApiKeyMasked {
  id: string;
  faculty_id: string;
  label: string;
  key_masked: string;
  is_active: boolean;
  created_at: string;
  last_used_at: string | null;
}

export interface FacultyApiKeyCreated {
  id: string;
  faculty_id: string;
  faculty_short_name: string;
  label: string;
  plaintext_key: string;
  key_masked: string;
  created_at: string;
}

export interface AdminRoomUpsertInput {
  name: string;
  building_location: string;
  capacity: number;
  opening_hours: OpeningHoursMap;
  is_temporarily_closed: boolean;
  allowed_roles: string[];
  access_method: string;
  access_note: string | null;
  facilities: string[];
  photo_urls?: string[];
  publication_status?: AdminEditablePublicationStatus;
  smoothing_enabled?: boolean;
}

export interface AdminOperatorSession {
  email: string;
  fullName: string;
  faculty: Faculty;
  bearerToken: string;
  authMode: "supabase_jwt" | "demo_token";
}

export function doesEmailMatchCampusDomain(
  email: string | null | undefined,
  campusDomain: string | null | undefined
): boolean {
  if (!email || !campusDomain) return false;
  const cleanedEmail = email.trim().toLowerCase();
  const atIdx = cleanedEmail.lastIndexOf("@");
  if (atIdx < 1) return false;
  const userDomain = cleanedEmail.slice(atIdx + 1);
  const target = campusDomain.trim().toLowerCase();
  return userDomain === target || userDomain.endsWith(`.${target}`);
}
