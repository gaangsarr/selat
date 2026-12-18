import type {
  ConnectionStatus,
  OpeningHoursMap,
  OpeningHoursSlot,
  Room,
  RoomStatus,
  RoomsSummary,
} from "./types";

const FRESHNESS_TTL_MINUTES = 15;

export function isIgnoreOpeningHoursEnabled(): boolean {
  const flag = (process.env.NEXT_PUBLIC_IGNORE_OPENING_HOURS ?? "false")
    .trim()
    .toLowerCase();
  return flag === "true" || flag === "1" || flag === "on";
}

interface JakartaTimeParts {
  weekdayIndex: number; // 0=Mon .. 6=Sun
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

function formatSlotLabel(slot: OpeningHoursSlot | null | undefined): string {
  if (!slot || !slot.open || !slot.close) {
    return "Tutup hari ini";
  }
  return `${slot.open.replace(":", ".")} - ${slot.close.replace(":", ".")}`;
}

export function evaluateOpeningHours(
  openingHours: OpeningHoursMap | null | undefined,
  now: Date = new Date()
): { isOpenNow: boolean; todayLabel: string; nextOpenLabel: string | null } {
  if (!openingHours) {
    return {
      isOpenNow: true,
      todayLabel: "08.00 - 20.00",
      nextOpenLabel: "Buka 08.00",
    };
  }

  const { weekdayIndex, hour, minute } = getJakartaTimeParts(now);
  const slot =
    weekdayIndex < 5
      ? openingHours.mon_fri
      : weekdayIndex === 5
        ? openingHours.sat
        : openingHours.sun;

  if (!slot || !slot.open || !slot.close) {
    const monSlot = openingHours.mon_fri;
    return {
      isOpenNow: false,
      todayLabel: "Tutup hari ini",
      nextOpenLabel: monSlot?.open
        ? `Buka Sen ${monSlot.open.replace(":", ".")}`
        : null,
    };
  }

  const todayLabel = formatSlotLabel(slot);
  const nowMins = hour * 60 + minute;
  const openMins = hmToMinutes(slot.open);
  const closeMins = hmToMinutes(slot.close);
  const isOpenNow = nowMins >= openMins && nowMins < closeMins;

  return {
    isOpenNow,
    todayLabel,
    nextOpenLabel: `Buka ${slot.open.replace(":", ".")}`,
  };
}

export interface EvaluatedRoomResult {
  status: RoomStatus;
  connection_status: ConnectionStatus;
  connection_label: string;
  occupancy_count: number | null;
  occupancy_pct: number | null;
  minutes_since_update: number | null;
  today_hours_label: string;
}

export function evaluateRoomState(input: {
  capacity: number;
  opening_hours: OpeningHoursMap | null | undefined;
  is_temporarily_closed: boolean;
  is_paired: boolean;
  last_occupancy_count: number | null;
  last_captured_at: string | null;
  now?: Date;
  ignore_opening_hours?: boolean;
}): EvaluatedRoomResult {
  const now = input.now ?? new Date();
  let minutesAgo: number | null = null;
  let isFresh = false;

  if (input.last_captured_at) {
    const capturedMs = Date.parse(input.last_captured_at);
    if (!Number.isNaN(capturedMs)) {
      const deltaSec = Math.max(0, (now.getTime() - capturedMs) / 1000);
      minutesAgo = Math.floor(deltaSec / 60);
      isFresh = deltaSec <= FRESHNESS_TTL_MINUTES * 60;
    }
  }

  const ignoreOpeningHours =
    input.ignore_opening_hours ?? isIgnoreOpeningHoursEnabled();
  const { isOpenNow, todayLabel } = evaluateOpeningHours(
    input.opening_hours,
    now
  );
  const isClosedNow =
    input.is_temporarily_closed || (!ignoreOpeningHours && !isOpenNow);

  let connectionStatus: ConnectionStatus;
  let connectionLabel: string;

  if (!input.is_paired && !input.last_captured_at) {
    connectionStatus = "belum_terhubung";
    connectionLabel = "Belum terhubung CCTV";
  } else if (isFresh) {
    connectionStatus = "terhubung";
    connectionLabel = "Terhubung";
  } else if (isClosedNow) {
    connectionStatus = "tidur_terjadwal";
    connectionLabel = "Tidur terjadwal";
  } else {
    connectionStatus = "terputus";
    connectionLabel =
      minutesAgo !== null ? `Terputus ${minutesAgo} mnt` : "Terputus";
  }

  // Strict Priority 1: Tutup
  if (isClosedNow) {
    return {
      status: "Tutup",
      connection_status: connectionStatus,
      connection_label: connectionLabel,
      occupancy_count: null,
      occupancy_pct: null,
      minutes_since_update: minutesAgo,
      today_hours_label: input.is_temporarily_closed
        ? "Tutup sementara"
        : todayLabel,
    };
  }

  // Strict Priority 2: Tidak Ada Data Terkini
  if (!isFresh || input.last_occupancy_count === null) {
    return {
      status: "Tidak Ada Data Terkini",
      connection_status: connectionStatus,
      connection_label: connectionLabel,
      occupancy_count: null,
      occupancy_pct: null,
      minutes_since_update: minutesAgo,
      today_hours_label: todayLabel,
    };
  }

  // Strict Priority 3: Live Occupancy Band
  const safeCap = Math.max(1, input.capacity);
  const rawPct = (input.last_occupancy_count / safeCap) * 100;
  const displayPct = Math.min(100, Math.max(0, Math.round(rawPct)));

  let status: RoomStatus;
  if (input.last_occupancy_count === 0) {
    status = "Kosong";
  } else if (rawPct < 50) {
    status = "Sepi";
  } else if (rawPct < 85) {
    status = "Ramai";
  } else {
    status = "Penuh";
  }

  return {
    status,
    connection_status: connectionStatus,
    connection_label: connectionLabel,
    occupancy_count: input.last_occupancy_count,
    occupancy_pct: displayPct,
    minutes_since_update: minutesAgo,
    today_hours_label: todayLabel,
  };
}

export function computeRoomsSummary(rooms: Room[]): RoomsSummary {
  let sepiAtauKosong = 0;
  let ramaiAtauPenuh = 0;
  let tutupAtauTanpaData = 0;

  for (const room of rooms) {
    if (room.status === "Kosong" || room.status === "Sepi") {
      sepiAtauKosong += 1;
    } else if (room.status === "Ramai" || room.status === "Penuh") {
      ramaiAtauPenuh += 1;
    } else {
      tutupAtauTanpaData += 1;
    }
  }

  return {
    sepi_atau_kosong: sepiAtauKosong,
    ramai_atau_penuh: ramaiAtauPenuh,
    tutup_atau_tanpa_data: tutupAtauTanpaData,
  };
}

export function formatRoomFreshness(room: Room): string {
  if (room.status === "Tutup") {
    if (room.is_temporarily_closed) {
      return "Tutup sementara";
    }
    const { nextOpenLabel } = evaluateOpeningHours(room.opening_hours);
    return nextOpenLabel ?? "Di luar jam buka";
  }

  if (room.minutes_since_update === null) {
    return "Belum ada kiriman";
  }

  if (room.minutes_since_update <= 0) {
    return "Baru saja";
  }

  if (room.minutes_since_update < 60) {
    return `${room.minutes_since_update} mnt lalu`;
  }

  const hours = Math.floor(room.minutes_since_update / 60);
  if (hours < 24) {
    return `${hours} jam lalu`;
  }

  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

export function formatWibTime(isoString: string | null): string {
  if (!isoString) return "--";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "--";

  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(parsed)
    .replace(":", ".");

  return `${formatted} WIB`;
}

export function formatScheduleBreakdown(
  openingHours: OpeningHoursMap | null | undefined
): { dayLabel: string; hoursLabel: string; isTodayGroup: boolean }[] {
  const { weekdayIndex } = getJakartaTimeParts(new Date());
  const monFri = formatSlotLabel(openingHours?.mon_fri);
  const sat = formatSlotLabel(openingHours?.sat);
  const sun = formatSlotLabel(openingHours?.sun);

  return [
    {
      dayLabel: "Senin - Jumat",
      hoursLabel: monFri === "Tutup hari ini" ? "Tutup" : `${monFri} WIB`,
      isTodayGroup: weekdayIndex < 5,
    },
    {
      dayLabel: "Sabtu",
      hoursLabel: sat === "Tutup hari ini" ? "Tutup" : `${sat} WIB`,
      isTodayGroup: weekdayIndex === 5,
    },
    {
      dayLabel: "Minggu",
      hoursLabel: sun === "Tutup hari ini" ? "Tutup" : `${sun} WIB`,
      isTodayGroup: weekdayIndex === 6,
    },
  ];
}

export function getActiveSegments(status: RoomStatus): number {
  switch (status) {
    case "Sepi":
      return 1;
    case "Ramai":
      return 3;
    case "Penuh":
      return 4;
    case "Kosong":
    case "Tidak Ada Data Terkini":
    case "Tutup":
    default:
      return 0;
  }
}

export const STATUS_SORT_ORDER: Record<RoomStatus, number> = {
  Kosong: 0,
  Sepi: 1,
  Ramai: 2,
  Penuh: 3,
  "Tidak Ada Data Terkini": 4,
  Tutup: 5,
};
