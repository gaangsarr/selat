/**
 * Kosakata bersama SELAT dalam dua bahasa.
 *
 * PENTING: nilai data seperti RoomStatus ("Tutup", "Sepi", ...) dan
 * ReportCategory tetap dalam Bahasa Indonesia karena menjadi kontrak
 * dengan Supabase & FastAPI. Fungsi di sini hanya menerjemahkan TAMPILAN.
 */
import type {
  ConnectionStatus,
  ReportCategory,
  ReportStatus,
  Room,
  RoomStatus,
} from "@/lib/types";
import { evaluateOpeningHours } from "@/lib/status-engine";
import type { Language } from "./config";

const ROOM_STATUS_EN: Record<RoomStatus, string> = {
  Tutup: "Closed",
  "Tidak Ada Data Terkini": "No recent data",
  Kosong: "Empty",
  Sepi: "Quiet",
  Ramai: "Busy",
  Penuh: "Full",
};

export function roomStatusLabel(status: RoomStatus, language: Language): string {
  if (language === "id") return status;
  return ROOM_STATUS_EN[status] ?? status;
}

const REPORT_CATEGORY_EN: Record<ReportCategory, string> = {
  "Jumlah orang berbeda jauh": "Headcount is way off",
  "Ruang tutup padahal tertulis buka": "Room is closed but listed as open",
  "Fasilitas tidak berfungsi": "Facilities aren't working",
  Lainnya: "Something else",
};

export function reportCategoryLabel(
  category: ReportCategory | string,
  language: Language
): string {
  if (language === "id") return category;
  return REPORT_CATEGORY_EN[category as ReportCategory] ?? category;
}

const REPORT_STATUS_LABEL: Record<ReportStatus, { id: string; en: string }> = {
  baru: { id: "Baru", en: "New" },
  diproses: { id: "Diproses", en: "In progress" },
  selesai: { id: "Selesai", en: "Resolved" },
};

export function reportStatusLabel(status: ReportStatus, language: Language): string {
  return REPORT_STATUS_LABEL[status]?.[language] ?? status;
}

const CONNECTION_STATUS_LABEL: Record<ConnectionStatus, { id: string; en: string }> = {
  belum_terhubung: { id: "Belum terhubung CCTV", en: "CCTV not connected" },
  terhubung: { id: "Terhubung", en: "Connected" },
  tidur_terjadwal: { id: "Tidur terjadwal", en: "Sleeping (off-hours)" },
  terputus: { id: "Terputus", en: "Offline" },
};

export function connectionStatusLabel(
  status: ConnectionStatus,
  language: Language
): string {
  return CONNECTION_STATUS_LABEL[status]?.[language] ?? status;
}

/** "08.00" -> "08:00" untuk tampilan Inggris. */
function enTime(hm: string): string {
  return hm.replace(".", ":");
}

/**
 * Menerjemahkan label dinamis dari Status Engine (web maupun FastAPI):
 * label jam buka, label koneksi, dan label kesegaran data.
 * Label yang tidak dikenali dikembalikan apa adanya (aman).
 */
export function translateEngineLabel(
  label: string | null | undefined,
  language: Language
): string {
  if (label === null || label === undefined) return "";
  if (language === "id") return label;

  const text = label.trim();

  const exact: Record<string, string> = {
    "Tutup hari ini": "Closed today",
    "Tutup sementara": "Temporarily closed",
    Tutup: "Closed",
    "Di luar jam buka": "Outside opening hours",
    "Belum ada kiriman": "No updates yet",
    "Baru saja": "Just now",
    "Belum terhubung CCTV": "CCTV not connected",
    Terhubung: "Connected",
    "Tidur terjadwal": "Sleeping (off-hours)",
    Terputus: "Offline",
  };
  if (exact[text]) return exact[text];

  let m = text.match(/^Terputus (\d+) mnt$/);
  if (m) return `Offline for ${m[1]} min`;

  m = text.match(/^Buka Sen (\d{1,2}[.:]\d{2})$/);
  if (m) return `Opens Mon at ${enTime(m[1])}`;

  m = text.match(/^Buka (\d{1,2}[.:]\d{2})$/);
  if (m) return `Opens at ${enTime(m[1])}`;

  m = text.match(/^(\d{1,2}[.:]\d{2})\s*[-–]\s*(\d{1,2}[.:]\d{2})( WIB)?$/);
  if (m) return `${enTime(m[1])} – ${enTime(m[2])}${m[3] ?? ""}`;

  m = text.match(/^(\d+) mnt lalu$/);
  if (m) return `${m[1]} min ago`;

  m = text.match(/^(\d+) jam lalu$/);
  if (m) return `${m[1]} hr ago`;

  m = text.match(/^(\d+) hari lalu$/);
  if (m) return Number(m[1]) === 1 ? "1 day ago" : `${m[1]} days ago`;

  return label;
}

/** Waktu asli terakhir data ruang diperbarui (tanpa diganti label jam buka saat tutup). */
export function formatRoomLastUpdatedLabel(
  room: Room,
  language: Language
): string {
  const mins = room.minutes_since_update;
  if (mins === null) {
    return language === "en" ? "No updates yet" : "Belum ada kiriman";
  }
  if (mins <= 0) {
    return language === "en" ? "Just now" : "Baru saja";
  }
  if (mins < 60) {
    return language === "en" ? `${mins} min ago` : `${mins} mnt lalu`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return language === "en" ? `${hours} hr ago` : `${hours} jam lalu`;
  }
  const days = Math.floor(hours / 24);
  if (language === "en") return days === 1 ? "1 day ago" : `${days} days ago`;
  return `${days} hari lalu`;
}

/** Versi dua bahasa dari `formatRoomFreshness` di status-engine. */
export function formatRoomFreshnessLabel(room: Room, language: Language): string {
  if (room.status === "Tutup") {
    if (room.is_temporarily_closed) {
      return language === "en" ? "Temporarily closed" : "Tutup sementara";
    }
    const { nextOpenLabel } = evaluateOpeningHours(room.opening_hours);
    if (nextOpenLabel) return translateEngineLabel(nextOpenLabel, language);
    return language === "en" ? "Outside opening hours" : "Di luar jam buka";
  }

  return formatRoomLastUpdatedLabel(room, language);
}

/** "12 orang" / "12 people" (bentuk tunggal untuk 1 di bahasa Inggris). */
export function peopleCount(count: number, language: Language): string {
  if (language === "en") return count === 1 ? "1 person" : `${count} people`;
  return `${count} orang`;
}

const FACILITY_EN: Record<string, string> = {
  "wi-fi": "Wi-Fi",
  stopkontak: "Power outlets",
  ac: "AC",
  "meja diskusi": "Discussion tables",
  "area diskusi": "Discussion area",
  diskusi: "Discussion area",
  "area tenang": "Quiet zone",
  "papan tulis": "Whiteboard",
  "layar proyektor": "Projector screen",
  "monitor eksternal": "External monitor",
  loker: "Lockers",
};

/**
 * Nama fasilitas untuk tampilan. Nilai yang tersimpan di database tetap
 * berbahasa Indonesia; nama yang tidak dikenali ditampilkan apa adanya.
 */
export function facilityLabel(facility: string, language: Language): string {
  if (language === "id") return facility;
  return FACILITY_EN[facility.trim().toLowerCase()] ?? facility;
}

function describeProgram(rest: string): string {
  // "Pascasarjana UI" -> "UI graduate", "Vokasi ITPLN" -> "ITPLN vocational"
  const grad = rest.match(/^Pascasarjana\s+(.+)$/);
  if (grad) return `${grad[1]} graduate`;
  const voc = rest.match(/^Vokasi\s+(.+)$/);
  if (voc) return `${voc[1]} vocational`;
  return rest;
}

/**
 * Peran yang boleh mengakses ruang (mis. "Mahasiswa UI" -> "UI students").
 * Peran yang tidak dikenali ditampilkan apa adanya.
 */
export function roleLabel(role: string, language: Language): string {
  if (language === "id") return role;
  const text = role.trim();
  const exact: Record<string, string> = {
    "Dosen & Tendik": "Faculty & staff",
    "Tamu Terdaftar": "Registered guests",
    Mahasiswa: "Students",
    Dosen: "Lecturers",
  };
  if (exact[text]) return exact[text];
  const student = text.match(/^Mahasiswa\s+(.+)$/);
  if (student) return `${describeProgram(student[1])} students`;
  const lecturer = text.match(/^Dosen\s+(.+)$/);
  if (lecturer) return `${lecturer[1]} lecturers`;
  return role;
}

const DAY_GROUP_EN: Record<string, string> = {
  "Senin - Jumat": "Monday – Friday",
  Sabtu: "Saturday",
  Minggu: "Sunday",
};

/** Menerjemahkan dayLabel dari `formatScheduleBreakdown`. */
export function dayGroupLabel(label: string, language: Language): string {
  if (language === "id") return label;
  return DAY_GROUP_EN[label] ?? label;
}
