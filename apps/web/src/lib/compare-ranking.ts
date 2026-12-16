import type { Language } from "./i18n/config";
import type { OpeningHoursMap, OpeningHoursSlot, Room } from "./types";

export const COMPARE_RANK_WEIGHTS = {
  occupancy: 0.6,
  remainingHours: 0.25,
  freeSeats: 0.15,
} as const;

export const COMPARE_RANK_THRESHOLDS = {
  remainingMinutesSaturation: 240,
  freeSeatsSaturation: 20,
  closingSoonMinutes: 30,
  closingSoonPenalty: 35,
} as const;

export type CompareRankTier = 1 | 2 | 3;

export type CompareBadgeTone = "best" | "neutral" | "warn" | "unavailable";

export interface RankedCompareRoom {
  room: Room;
  rank: number;
  tier: CompareRankTier;
  isRecommended: boolean;
  isClosingSoon: boolean;
  remainingMinutes: number;
  freeSeats: number | null;
  score: number;
  subScores: {
    occupancy: number;
    remainingHours: number;
    freeSeats: number;
    penalty: number;
  };
}

interface JakartaTimeParts {
  weekdayIndex: number;
  hour: number;
  minute: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

const DEFAULT_WEEKDAY_SLOT: OpeningHoursSlot = {
  open: "08:00",
  close: "20:00",
};

function getJakartaTimeParts(date: Date): JakartaTimeParts {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  let weekday = "Mon";
  let hour = 0;
  let minute = 0;

  for (const part of parts) {
    if (part.type === "weekday") weekday = part.value;
    if (part.type === "hour") hour = Number(part.value) % 24;
    if (part.type === "minute") minute = Number(part.value);
  }

  return {
    weekdayIndex: WEEKDAY_MAP[weekday] ?? 0,
    hour,
    minute,
  };
}

function hmToMinutes(hm: string): number {
  const [h, m] = hm.trim().split(":");
  return Number(h || 0) * 60 + Number(m || 0);
}

/**
 * Menghitung sisa menit operasional hari ini menurut zona waktu WIB (Asia/Jakarta).
 * Mengembalikan 0 bila ruang di luar jam buka atau jadwal hari ini kosong.
 */
export function getRemainingOpenMinutesWib(
  openingHours: OpeningHoursMap | null | undefined,
  now: Date = new Date()
): number {
  const { weekdayIndex, hour, minute } = getJakartaTimeParts(now);
  const slot: OpeningHoursSlot | null | undefined = !openingHours
    ? DEFAULT_WEEKDAY_SLOT
    : weekdayIndex < 5
      ? openingHours.mon_fri
      : weekdayIndex === 5
        ? openingHours.sat
        : openingHours.sun;

  if (!slot || !slot.open || !slot.close) {
    return 0;
  }

  const nowMins = hour * 60 + minute;
  const openMins = hmToMinutes(slot.open);
  const closeMins = hmToMinutes(slot.close);

  if (nowMins < openMins || nowMins >= closeMins) {
    return 0;
  }

  return Math.max(0, closeMins - nowMins);
}

function roundScore(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function evaluateSingleRoom(
  room: Room,
  now: Date
): Omit<RankedCompareRoom, "rank"> {
  if (room.status === "Tutup" || room.is_temporarily_closed) {
    return {
      room,
      tier: 3,
      isRecommended: false,
      isClosingSoon: false,
      remainingMinutes: 0,
      freeSeats: null,
      score: 0,
      subScores: {
        occupancy: 0,
        remainingHours: 0,
        freeSeats: 0,
        penalty: 0,
      },
    };
  }

  const remainingMinutes = getRemainingOpenMinutesWib(room.opening_hours, now);

  if (
    room.status === "Tidak Ada Data Terkini" ||
    room.occupancy_count === null ||
    room.occupancy_pct === null
  ) {
    return {
      room,
      tier: 2,
      isRecommended: false,
      isClosingSoon: false,
      remainingMinutes,
      freeSeats: null,
      score: 0,
      subScores: {
        occupancy: 0,
        remainingHours: 0,
        freeSeats: 0,
        penalty: 0,
      },
    };
  }

  const clampedPct = Math.min(100, Math.max(0, room.occupancy_pct));
  const freeSeats = Math.max(0, room.capacity - room.occupancy_count);

  const occupancyScore = 100 - clampedPct;
  const remainingHoursScore = Math.min(
    100,
    (remainingMinutes / COMPARE_RANK_THRESHOLDS.remainingMinutesSaturation) *
      100
  );
  const freeSeatsScore = Math.min(
    100,
    (freeSeats / COMPARE_RANK_THRESHOLDS.freeSeatsSaturation) * 100
  );

  const rawScore =
    COMPARE_RANK_WEIGHTS.occupancy * occupancyScore +
    COMPARE_RANK_WEIGHTS.remainingHours * remainingHoursScore +
    COMPARE_RANK_WEIGHTS.freeSeats * freeSeatsScore;

  const isClosingSoon =
    remainingMinutes > 0 &&
    remainingMinutes < COMPARE_RANK_THRESHOLDS.closingSoonMinutes;
  const penalty = isClosingSoon
    ? COMPARE_RANK_THRESHOLDS.closingSoonPenalty
    : 0;
  const finalScore = roundScore(Math.max(0, rawScore - penalty));

  return {
    room,
    tier: 1,
    isRecommended: !isClosingSoon && room.status !== "Penuh",
    isClosingSoon,
    remainingMinutes,
    freeSeats,
    score: finalScore,
    subScores: {
      occupancy: roundScore(occupancyScore),
      remainingHours: roundScore(remainingHoursScore),
      freeSeats: roundScore(freeSeatsScore),
      penalty,
    },
  };
}

/**
 * Mengurutkan 2 sampai 3 ruang belajar yang dibandingkan menjadi peringkat 1..N
 * memakai Strict Tier Gating + Weighted Sum Model (kepadatan 60%, sisa buka 25%, kursi kosong 15%).
 */
export function rankComparedRooms(
  rooms: Room[],
  now: Date = new Date()
): RankedCompareRoom[] {
  const evaluated = rooms.map((room) => evaluateSingleRoom(room, now));

  evaluated.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.score !== b.score) return b.score - a.score;

    const pctA = a.room.occupancy_pct ?? 999;
    const pctB = b.room.occupancy_pct ?? 999;
    if (pctA !== pctB) return pctA - pctB;

    if (a.remainingMinutes !== b.remainingMinutes) {
      return b.remainingMinutes - a.remainingMinutes;
    }

    const seatsA = a.freeSeats ?? -1;
    const seatsB = b.freeSeats ?? -1;
    if (seatsA !== seatsB) return seatsB - seatsA;

    return a.room.name.localeCompare(b.room.name, "id");
  });

  return evaluated.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

export function formatRemainingDuration(
  minutes: number,
  language: Language
): string {
  if (minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (language === "en") {
    if (hours > 0 && mins > 0) return `${hours} hr ${mins} min`;
    if (hours > 0) return `${hours} hr`;
    return `${mins} min`;
  }

  if (hours > 0 && mins > 0) return `${hours} jam ${mins} mnt`;
  if (hours > 0) return `${hours} jam`;
  return `${mins} mnt`;
}

export function formatCompareRankBadge(
  entry: RankedCompareRoom,
  language: Language
): { label: string; tone: CompareBadgeTone } {
  if (entry.tier !== 1) {
    return {
      label: language === "en" ? "Not recommended" : "Tidak disarankan",
      tone: "unavailable",
    };
  }

  if (entry.rank === 1) {
    if (entry.isClosingSoon || entry.room.status === "Penuh") {
      return {
        label: language === "en" ? "#1 Best available" : "#1 Terbaik saat ini",
        tone: "warn",
      };
    }
    return {
      label: language === "en" ? "#1 Top pick" : "#1 Paling disarankan",
      tone: "best",
    };
  }

  if (entry.isClosingSoon) {
    return {
      label:
        language === "en"
          ? `#${entry.rank} Closing soon`
          : `#${entry.rank} Hampir tutup`,
      tone: "warn",
    };
  }

  if (entry.rank === 2) {
    return {
      label: language === "en" ? "#2 Runner-up" : "#2 Pilihan kedua",
      tone: "neutral",
    };
  }

  return {
    label:
      language === "en"
        ? `#${entry.rank} Option`
        : `#${entry.rank} Pilihan ketiga`,
    tone: "neutral",
  };
}

export function formatCompareRankReason(
  entry: RankedCompareRoom,
  language: Language
): string {
  const { room, tier, rank, isClosingSoon, remainingMinutes, freeSeats } =
    entry;

  if (tier === 3) {
    if (room.is_temporarily_closed) {
      return language === "en"
        ? "Temporarily closed, not recommended now"
        : "Tutup sementara, tidak disarankan sekarang";
    }
    return language === "en"
      ? "Currently closed, not recommended now"
      : "Sedang tutup, tidak disarankan sekarang";
  }

  if (tier === 2) {
    return language === "en"
      ? "No recent data, not recommended now"
      : "Belum ada data terkini, tidak disarankan sekarang";
  }

  const dur = formatRemainingDuration(remainingMinutes, language);
  const occPct = room.occupancy_pct ?? 0;
  const seats = freeSeats ?? 0;

  if (isClosingSoon) {
    return language === "en"
      ? `Closing soon (${dur} left)`
      : `Hampir tutup (${dur} lagi)`;
  }

  if (room.status === "Penuh") {
    return language === "en"
      ? `Nearly full (${occPct}% full, ${seats} ${seats === 1 ? "seat" : "seats"} left)`
      : `Hampir penuh (${occPct}% terisi, sisa ${seats} kursi)`;
  }

  if (rank === 1) {
    if (room.occupancy_count === 0) {
      if (dur) {
        return language === "en"
          ? `Empty (${seats} ${seats === 1 ? "seat" : "seats"} free), open ${dur} more`
          : `Masih kosong (${seats} kursi), buka ${dur} lagi`;
      }
      return language === "en"
        ? `Empty (${seats} ${seats === 1 ? "seat" : "seats"} free)`
        : `Masih kosong (${seats} kursi)`;
    }

    if (dur) {
      return language === "en"
        ? `Least crowded (${occPct}% full, open ${dur} more)`
        : `Paling lega (${occPct}% terisi, buka ${dur} lagi)`;
    }
    return language === "en"
      ? `Least crowded (${occPct}% full, ${seats} ${seats === 1 ? "seat" : "seats"} left)`
      : `Paling lega (${occPct}% terisi, sisa ${seats} kursi)`;
  }

  if (dur) {
    return language === "en"
      ? `${occPct}% full, ${seats} ${seats === 1 ? "seat" : "seats"} left, open ${dur} more`
      : `${occPct}% terisi, sisa ${seats} kursi, buka ${dur} lagi`;
  }

  return language === "en"
    ? `${occPct}% full, ${seats} ${seats === 1 ? "seat" : "seats"} left`
    : `${occPct}% terisi, sisa ${seats} kursi`;
}
