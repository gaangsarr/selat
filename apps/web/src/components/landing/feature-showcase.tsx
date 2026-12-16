"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Bookmark,
  Check,
  Clock,
  Columns2,
  DoorOpen,
  MapPin,
  Search,
  Users,
  Wifi,
} from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  OccupancyBar,
  SegmentedOccupancyMeter,
  StatusBadge,
} from "@/components/status-badge";
import type { RoomStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { Language } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-context";
import { facilityLabel, translateEngineLabel } from "@/lib/i18n/labels";

/** Nama ruang & lokasi contoh pada demo, versi bahasa Inggris. */
const DEMO_TEXT_EN: Record<string, string> = {
  "Ruang Baca Lantai 2": "Reading Room, Level 2",
  "Ruang Baca Lt 2": "Reading Room L2",
  "Study Area Gedung Baru": "New Building Study Area",
  "Ruang Baca Fasilkom": "Fasilkom Reading Room",
  "Ruang Belajar Teknik": "Engineering Study Room",
  "Fasilkom Lt 2": "Fasilkom, Level 2",
  "Perpustakaan Pusat": "Main Library",
  "Gedung B FMIPA Lt 1": "FMIPA Building B, Level 1",
};

function demoText(text: string, language: Language): string {
  if (language === "id") return text;
  return DEMO_TEXT_EN[text] ?? text;
}

/** "Area tenang · Stopkontak · Wi-Fi" -> "Quiet zone, Power outlets, Wi-Fi" */
function facilityList(meta: string, language: Language): string {
  return meta
    .split(" · ")
    .map((fac) => facilityLabel(fac, language))
    .join(", ");
}

function useShowcaseStep(
  stepCount: number,
  intervalMs: number,
  paused: boolean
) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries.some((entry) => entry.isIntersecting));
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (paused || hovered || !inView) return;
    const timer = window.setInterval(() => {
      setStep((prev) => (prev + 1) % stepCount);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [hovered, inView, intervalMs, paused, stepCount]);

  return {
    ref,
    step,
    hoverProps: {
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Live Occupancy Micro-Demo                                               */
/* -------------------------------------------------------------------------- */
const OCCUPANCY_FRAMES: {
  count: number;
  capacity: number;
  pct: number;
  status: RoomStatus;
  freshness: string;
  freshnessEn: string;
}[] = [
  {
    count: 12,
    capacity: 40,
    pct: 30,
    status: "Sepi",
    freshness: "Diperbarui 1 menit lalu",
    freshnessEn: "Updated 1 min ago",
  },
  {
    count: 26,
    capacity: 40,
    pct: 65,
    status: "Ramai",
    freshness: "Diperbarui baru saja",
    freshnessEn: "Updated just now",
  },
  {
    count: 0,
    capacity: 40,
    pct: 0,
    status: "Kosong",
    freshness: "Diperbarui 2 menit lalu",
    freshnessEn: "Updated 2 min ago",
  },
];

function LiveOccupancyPreview({ paused }: { paused: boolean }) {
  const { ref, step, hoverProps } = useShowcaseStep(
    OCCUPANCY_FRAMES.length,
    2800,
    paused
  );
  const frame = OCCUPANCY_FRAMES[step];
  const { language, tr } = useLanguage();

  return (
    <div
      ref={ref}
      {...hoverProps}
      aria-hidden="true"
      className="group relative rounded-[28px] bg-[#EEF7FD] p-5 sm:p-8"
    >
      <div className="relative">
        {/* Maskot Selly mengintip tepat di belakang card putih */}
        <div className="pointer-events-none absolute -top-[74px] right-6 z-0 w-[98px] rotate-[13deg] select-none transition-transform duration-300 ease-out group-hover:-translate-y-1.5 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
          <Image
            src="/brand/sely-lambai.svg"
            alt=""
            width={241}
            height={268}
            className="h-auto w-full drop-shadow-[0_8px_14px_rgba(10,105,158,0.15)]"
          />
        </div>
        <div className="relative z-10 rounded-[22px] border border-[#D4E9F8] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(30,43,79,0.14)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-base font-extrabold tracking-tight text-selat-navy sm:text-lg">
              {demoText("Ruang Baca Lantai 2", language)}
            </p>
            <p className="mt-0.5 text-xs font-medium text-selat-muted">
              {tr(
                `Perpustakaan Pusat, kapasitas ${frame.capacity} kursi`,
                `Main Library, ${frame.capacity} seats`
              )}
            </p>
          </div>
          <StatusBadge status={frame.status} />
        </div>

        <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-3xl font-extrabold tracking-tight text-selat-navy transition-all duration-300 sm:text-[34px]">
            {frame.count}
            <span className="text-lg font-semibold text-selat-subtle">
              /{frame.capacity} {tr("orang", "people")}
            </span>
          </p>
          <span className="text-xs font-semibold text-selat-subtle">
            {tr(frame.freshness, frame.freshnessEn)}
          </span>
        </div>

        <OccupancyBar
          status={frame.status}
          occupancyPct={frame.pct}
          className="mt-3.5 h-2.5"
        />
        <SegmentedOccupancyMeter status={frame.status} className="mt-2.5" />

        <div className="mt-4 flex items-center justify-between border-t border-[#EBF3FA] pt-3.5 text-xs font-semibold text-selat-muted">
          <span>{tr(`${frame.pct}% terisi`, `${frame.pct}% full`)}</span>
          <span>
            {tr(
              `${frame.capacity - frame.count} kursi tersisa`,
              `${frame.capacity - frame.count} seats left`
            )}
          </span>
        </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Smart Discovery Micro-Demo                                              */
/* -------------------------------------------------------------------------- */
const DISCOVERY_STEPS = [
  {
    query: "Area tenang",
    activeFilter: "Area tenang",
    matchedIds: ["rb2", "rbf"],
  },
  {
    query: "Stopkontak",
    activeFilter: "Stopkontak",
    matchedIds: ["sagb", "rb2"],
  },
  {
    query: "Area diskusi",
    activeFilter: "Area diskusi",
    matchedIds: ["sagb", "fib"],
  },
] as const;

const DISCOVERY_FILTERS = [
  "Area tenang",
  "Stopkontak",
  "Wi-Fi",
  "Area diskusi",
] as const;

const DISCOVERY_ROOMS: {
  id: string;
  name: string;
  meta: string;
  status: RoomStatus;
}[] = [
  {
    id: "rb2",
    name: "Ruang Baca Lantai 2",
    meta: "Area tenang · Stopkontak · Wi-Fi",
    status: "Sepi",
  },
  {
    id: "sagb",
    name: "Study Area Gedung Baru",
    meta: "Stopkontak · Area diskusi · Wi-Fi",
    status: "Sepi",
  },
  {
    id: "rbf",
    name: "Ruang Baca Fasilkom",
    meta: "Area tenang · AC · Wi-Fi",
    status: "Kosong",
  },
  {
    id: "fib",
    name: "Study Space FIB",
    meta: "Area diskusi · Stopkontak · Wi-Fi",
    status: "Ramai",
  },
];

function SmartDiscoveryPreview({ paused }: { paused: boolean }) {
  const { ref, step, hoverProps } = useShowcaseStep(
    DISCOVERY_STEPS.length,
    2800,
    paused
  );
  const current = DISCOVERY_STEPS[step];
  const { language } = useLanguage();

  return (
    <div
      ref={ref}
      {...hoverProps}
      aria-hidden="true"
      className="rounded-[28px] border border-[#DCEBF7] bg-white p-5 shadow-[0_14px_34px_-18px_rgba(30,43,79,0.10)] sm:p-7"
    >
      {/* Simulated Search Input */}
      <div className="flex items-center gap-2.5 rounded-2xl border border-[#CBE4F8] bg-white px-4 py-3 shadow-2xs">
        <Search className="h-4 w-4 shrink-0 text-[#0A699E]" />
        <span className="text-sm font-semibold text-selat-navy transition-opacity duration-300">
          {facilityLabel(current.query, language)}
        </span>
      </div>

      {/* Filter Chips */}
      <div className="mt-3.5 flex flex-wrap gap-2">
        {DISCOVERY_FILTERS.map((filter) => {
          const isSelected = filter === current.activeFilter;
          return (
            <span
              key={filter}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all duration-300",
                isSelected
                  ? "border-[#0C7BB8] bg-[#0C7BB8] text-white shadow-xs"
                  : "border-[#D4E9F8] bg-white text-selat-muted"
              )}
            >
              {isSelected && <Check className="h-3.5 w-3.5" />}
              <span>{facilityLabel(filter, language)}</span>
            </span>
          );
        })}
      </div>

      {/* Filtered Room Results */}
      <div className="mt-4 space-y-2">
        {DISCOVERY_ROOMS.map((room) => {
          const isMatch = (current.matchedIds as readonly string[]).includes(
            room.id
          );
          return (
            <div
              key={room.id}
              className={cn(
                "flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-all duration-500",
                isMatch
                  ? "border-[#8CC9EE] bg-[#F4FAFE] opacity-100 shadow-[0_6px_18px_-12px_rgba(12,123,184,0.28)]"
                  : "border-transparent bg-[#F7FBFE]/60 opacity-45"
              )}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-selat-navy">
                  {demoText(room.name, language)}
                </p>
                <p className="truncate text-xs font-medium text-selat-muted">
                  {facilityList(room.meta, language)}
                </p>
              </div>
              <StatusBadge status={room.status} size="sm" />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Space Comparison Micro-Demo                                             */
/* -------------------------------------------------------------------------- */
const COMPARISON_PAIRS = [
  {
    winnerIndex: 0,
    rooms: [
      {
        name: "Ruang Baca Lt 2",
        pct: 25,
        seatsLeft: 30,
        status: "Sepi" as RoomStatus,
        hours: "07.00 - 21.00",
        facilities: ["Wi-Fi", "AC", "Stopkontak"],
      },
      {
        name: "Ruang Belajar Teknik",
        pct: 95,
        seatsLeft: 2,
        status: "Penuh" as RoomStatus,
        hours: "07.00 - 22.00",
        facilities: ["Wi-Fi", "AC", "Stopkontak"],
      },
    ],
  },
  {
    winnerIndex: 1,
    rooms: [
      {
        name: "Study Space FIB",
        pct: 70,
        seatsLeft: 12,
        status: "Ramai" as RoomStatus,
        hours: "07.00 - 21.00",
        facilities: ["Wi-Fi", "Stopkontak", "Diskusi"],
      },
      {
        name: "Science Hub FMIPA",
        pct: 0,
        seatsLeft: 32,
        status: "Kosong" as RoomStatus,
        hours: "07.00 - 21.00",
        facilities: ["Wi-Fi", "Stopkontak", "Papan tulis"],
      },
    ],
  },
];

function SpaceComparisonPreview({ paused }: { paused: boolean }) {
  const { ref, step, hoverProps } = useShowcaseStep(
    COMPARISON_PAIRS.length,
    3200,
    paused
  );
  const pair = COMPARISON_PAIRS[step];
  const { language, tr } = useLanguage();

  return (
    <div
      ref={ref}
      {...hoverProps}
      aria-hidden="true"
      className="rounded-[28px] bg-[#EEF7FD] p-4 sm:p-7"
    >
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {pair.rooms.map((room, idx) => {
          const isWinner = idx === pair.winnerIndex;
          return (
            <div
              key={`${step}-${room.name}`}
              className={cn(
                "selat-animate-panel rounded-[22px] border p-5 transition-all duration-300",
                isWinner
                  ? "border-[#0C7BB8] bg-white shadow-[0_14px_30px_-16px_rgba(12,123,184,0.3)] ring-2 ring-[#0C7BB8]/15"
                  : "border-[#D4E9F8] bg-white/85"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-extrabold text-selat-navy">
                  {demoText(room.name, language)}
                </p>
                <StatusBadge status={room.status} size="sm" />
              </div>

              <p
                className={cn(
                  "mt-4 text-3xl font-extrabold tracking-tight",
                  isWinner ? "text-[#0A699E]" : "text-selat-navy"
                )}
              >
                {room.pct}%
              </p>
              <p className="mt-0.5 text-xs font-semibold text-selat-muted">
                {tr(
                  `${room.seatsLeft} kursi tersisa`,
                  room.seatsLeft === 1 ? "1 seat left" : `${room.seatsLeft} seats left`
                )}
              </p>

              <OccupancyBar
                status={room.status}
                occupancyPct={room.pct}
                className="mt-3"
              />

              <div className="mt-4 space-y-2 border-t border-[#EBF3FA] pt-3.5 text-xs font-medium text-selat-muted">
                <div className="flex items-center justify-between">
                  <span>{tr("Jam buka", "Hours")}</span>
                  <span className="font-bold text-selat-navy">
                    {translateEngineLabel(room.hours, language)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {room.facilities.map((fac) => (
                    <span
                      key={fac}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#F1F8FD] px-2 py-0.5 text-[11px] font-semibold text-selat-navy"
                    >
                      <Check className="h-3 w-3 text-[#146343]" />
                      <span>{facilityLabel(fac, language)}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Personal Favorites Micro-Demo                                           */
/* -------------------------------------------------------------------------- */
const FAVORITE_SPOTS: {
  name: string;
  location: string;
  status: RoomStatus;
  occupied: number;
  capacity: number;
}[] = [
  {
    name: "Study Area Gedung Baru",
    location: "Fasilkom Lt 2",
    status: "Sepi",
    occupied: 12,
    capacity: 36,
  },
  {
    name: "Ruang Baca Lantai 2",
    location: "Perpustakaan Pusat",
    status: "Sepi",
    occupied: 10,
    capacity: 40,
  },
  {
    name: "Science Hub",
    location: "Gedung B FMIPA Lt 1",
    status: "Kosong",
    occupied: 0,
    capacity: 32,
  },
];

function PersonalFavoritesPreview({ paused }: { paused: boolean }) {
  const { ref, step, hoverProps } = useShowcaseStep(
    FAVORITE_SPOTS.length,
    2400,
    paused
  );
  const { language, tr } = useLanguage();

  return (
    <div
      ref={ref}
      {...hoverProps}
      aria-hidden="true"
      className="rounded-[28px] border border-[#DCEBF7] bg-white p-5 shadow-[0_14px_34px_-18px_rgba(30,43,79,0.10)] sm:p-7"
    >
      <div className="flex items-center justify-between pb-3.5">
        <p className="text-sm font-extrabold text-selat-navy">
          {tr("Ruang favorit tersimpan", "Saved rooms")}
        </p>
        <span className="text-xs font-semibold text-selat-subtle">
          {tr("3 ruang dipantau", "Watching 3 rooms")}
        </span>
      </div>

      <div className="space-y-2.5">
        {FAVORITE_SPOTS.map((spot, idx) => {
          const highlighted = idx === step;
          return (
            <div
              key={spot.name}
              className={cn(
                "flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 transition-all duration-400",
                highlighted
                  ? "border-[#8CC9EE] bg-[#F4FAFE] shadow-[0_8px_22px_-12px_rgba(12,123,184,0.28)]"
                  : "border-[#E6F1FA] bg-[#FAFDFE]"
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-300",
                    highlighted
                      ? "bg-[#0C7BB8] text-white"
                      : "bg-[#DDF3FD] text-[#0A699E]"
                  )}
                >
                  <Bookmark className="h-4 w-4 fill-current" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-selat-navy">
                    {demoText(spot.name, language)}
                  </p>
                  <p className="truncate text-xs font-medium text-selat-muted">
                    {demoText(spot.location, language)}, {spot.occupied}/
                    {spot.capacity} {tr("orang", "people")}
                  </p>
                </div>
              </div>
              <StatusBadge status={spot.status} size="sm" />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Space Information Micro-Demo                                            */
/* -------------------------------------------------------------------------- */
const SPACE_INFO_ROWS = [
  {
    Icon: Clock,
    label: { id: "Jam buka hari ini", en: "Today's hours" },
    value: { id: "07.00 - 21.00 WIB", en: "07:00 – 21:00 WIB" },
  },
  {
    Icon: MapPin,
    label: { id: "Lokasi ruang", en: "Location" },
    value: { id: "Perpustakaan Pusat Lt 2", en: "Main Library, Level 2" },
  },
  {
    Icon: Users,
    label: { id: "Kapasitas ruang", en: "Capacity" },
    value: {
      id: "40 kursi (Mahasiswa, Dosen, Staf)",
      en: "40 seats (Students, lecturers, staff)",
    },
  },
  {
    Icon: DoorOpen,
    label: { id: "Cara masuk", en: "How to get in" },
    value: {
      id: "Tap KTM di gerbang pintu masuk",
      en: "Tap your student ID at the entrance gate",
    },
  },
  {
    Icon: Wifi,
    label: { id: "Fasilitas tersedia", en: "Facilities" },
    value: {
      id: "Wi-Fi kampus, Stopkontak, AC, Area tenang",
      en: "Campus Wi-Fi, power outlets, AC, quiet zone",
    },
  },
] as const;

function SpaceInformationPreview({ paused }: { paused: boolean }) {
  const { ref, step, hoverProps } = useShowcaseStep(
    SPACE_INFO_ROWS.length,
    2100,
    paused
  );
  const { language, tr } = useLanguage();

  return (
    <div
      ref={ref}
      {...hoverProps}
      aria-hidden="true"
      className="rounded-[28px] border border-[#D4E9F8] bg-white p-5 shadow-[0_14px_34px_-18px_rgba(30,43,79,0.12)] sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBF3FA] pb-4">
        <div>
          <p className="text-base font-extrabold text-selat-navy sm:text-lg">
            {demoText("Ruang Baca Lantai 2", language)}
          </p>
          <p className="text-xs font-medium text-selat-muted">
            {tr(
              "Informasi lengkap sebelum berkunjung",
              "Everything you need to know before you go"
            )}
          </p>
        </div>
        <StatusBadge status="Sepi" size="sm" />
      </div>

      <div className="mt-3.5 space-y-1.5">
        {SPACE_INFO_ROWS.map(({ Icon, label, value }, idx) => {
          const active = idx === step;
          return (
            <div
              key={label.id}
              className={cn(
                "flex items-center gap-3.5 rounded-2xl px-3.5 py-2.5 transition-colors duration-400",
                active ? "bg-[#EEF8FE]" : "bg-transparent"
              )}
            >
              <div
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-400",
                  active
                    ? "bg-[#0C7BB8] text-white"
                    : "bg-[#F1F8FD] text-[#0A699E]"
                )}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-selat-subtle">
                  {label[language]}
                </p>
                <p className="truncate text-sm font-bold text-selat-navy">
                  {value[language]}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Feature Showcase Section                                              */
/* -------------------------------------------------------------------------- */
const MOBILE_FEATURES = [
  {
    key: "occupancy",
    kicker: { id: "Okupansi terkini", en: "Live occupancy" },
    title: {
      id: "Tahu kondisinya sebelum berangkat",
      en: "Know how busy it is before you go",
    },
    desc: {
      id: "Angka keterisian ruang diperbarui berkala langsung dari perangkat lokal kampus.",
      en: "Headcount updates refresh regularly straight from on-campus devices.",
    },
    Icon: Users,
    featured: true,
  },
  {
    key: "filters",
    kicker: { id: "Pencarian dan filter", en: "Search and filters" },
    title: {
      id: "Cari sesuai kebutuhan belajarmu",
      en: "Find a room that fits your study style",
    },
    desc: {
      id: "Saring berdasarkan stopkontak, area tenang, fakultas, dan status ruang.",
      en: "Filter by power outlets, quiet zones, faculty, and live availability.",
    },
    Icon: Search,
    featured: false,
  },
  {
    key: "compare",
    kicker: { id: "Bandingkan ruang", en: "Compare rooms" },
    title: {
      id: "Bandingkan hingga 3 ruang sekaligus",
      en: "Compare up to 3 spaces side by side",
    },
    desc: {
      id: "Lihat sisa kursi, fasilitas, dan jam tutup berdampingan supaya cepat memilih.",
      en: "Check free seats, facilities, and closing hours together to decide faster.",
    },
    Icon: Columns2,
    featured: false,
  },
  {
    key: "favorites",
    kicker: { id: "Ruang favorit", en: "Saved rooms" },
    title: {
      id: "Tempat andalan langsung di jangkauan",
      en: "Your regular spots, one tap away",
    },
    desc: {
      id: "Simpan ruang favoritmu untuk langsung cek kondisinya tanpa mencari ulang.",
      en: "Bookmark your go-to rooms to check them instantly next time.",
    },
    Icon: Bookmark,
    featured: false,
  },
  {
    key: "info",
    kicker: { id: "Informasi ruang lengkap", en: "Complete room info" },
    title: {
      id: "Detail jam buka dan aturan masuk jelas",
      en: "Clear hours and entry rules upfront",
    },
    desc: {
      id: "Cek jam operasional WIB, lantai gedung, kapasitas, dan akses KTM sebelum datang.",
      en: "See opening hours (WIB), floor, capacity, and student-ID rules before visiting.",
    },
    Icon: Clock,
    featured: false,
  },
] as const;

export function FeatureShowcase() {
  const { language } = useLanguage();
  const isEn = language === "en";
  const featuredMobile = MOBILE_FEATURES[0];
  const secondaryMobile = MOBILE_FEATURES.slice(1);

  return (
    <section
      id="fitur-selat"
      aria-labelledby="heading-fitur-selat"
      className="py-12 sm:py-16 lg:py-28"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        {/* Section Header */}
        <ScrollReveal className="max-w-2xl">
          <p className="text-xs font-bold text-[#0A699E] lg:hidden">
            {isEn ? "Key features" : "Fitur utama"}
          </p>
          <h2
            id="heading-fitur-selat"
            className="mt-1.5 text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-selat-navy sm:text-4xl lg:mt-0 lg:text-[42px]"
          >
            {isEn ? (
              <>
                Your campus, your study space,{" "}
                <span className="text-[#0A699E]">your way.</span>
              </>
            ) : (
              <>
                Kampusmu, ruang belajarmu,{" "}
                <span className="text-[#0A699E]">caramu sendiri.</span>
              </>
            )}
          </h2>
          <p className="mt-2.5 text-sm leading-[1.68] font-medium text-selat-muted sm:mt-3 sm:text-base">
            {isEn
              ? "From checking for empty seats to comparing facilities, everything is designed to make picking a place to study a lot simpler."
              : "Dari mengecek kursi kosong sampai membandingkan fasilitas, semua dirancang agar memilih tempat belajar jadi jauh lebih ringkas."}
          </p>
        </ScrollReveal>

        {/* Mobile & Tablet (< 1024px): Highlighted Milky Container with Flagship Feature + Scannable List */}
        <div className="relative mt-14 sm:mt-16 lg:hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-[52px] right-5 z-0 w-[72px] rotate-[12deg] select-none sm:-top-[58px] sm:right-6 sm:w-[80px]"
          >
            <Image
              src="/brand/sely-lambai.svg"
              alt=""
              width={241}
              height={268}
              className="h-auto w-full drop-shadow-[0_6px_12px_rgba(10,105,158,0.14)]"
            />
          </div>
          <div className="relative z-10 rounded-[26px] border border-[#CBE4F8] bg-white p-4 shadow-[0_14px_34px_-18px_rgba(30,43,79,0.12)] sm:p-6">
          {/* Flagship Feature Highlight */}
          <div className="rounded-2xl bg-[#EEF8FE] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#0A699E]">
                {featuredMobile.kicker[language]}
              </p>
              <StatusBadge status="Sepi" size="sm" />
            </div>
            <h3 className="mt-2 text-lg leading-[1.26] font-bold tracking-[-0.02em] text-selat-navy sm:text-xl">
              {featuredMobile.title[language]}
            </h3>
            <p className="mt-1.5 text-sm leading-[1.6] font-medium text-selat-muted">
              {featuredMobile.desc[language]}
            </p>
            <SegmentedOccupancyMeter status="Sepi" className="mt-3.5" />
          </div>

          {/* Supporting Features List */}
          <div className="mt-2 divide-y divide-[#E4F0FA] sm:mt-5 sm:grid sm:grid-cols-2 sm:gap-x-6 sm:gap-y-5 sm:divide-y-0">
            {secondaryMobile.map(({ key, kicker, title, desc, Icon }) => (
              <div
                key={key}
                className="flex items-start gap-3.5 py-4 last:pb-1 sm:py-0"
              >
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF6FD] text-[#0A699E]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold text-[#0A699E]">
                    {kicker[language]}
                  </p>
                  <h3 className="mt-0.5 text-[15px] leading-snug font-bold tracking-[-0.01em] text-selat-navy">
                    {title[language]}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted sm:text-[13px]">
                    {desc[language]}
                  </p>
                </div>
              </div>
            ))}
          </div>
          </div>
        </div>

        {/* Desktop (>= 1024px): 5 Varied Showcase Rows with Interactive Previews */}
        <div className="mt-16 hidden divide-y divide-[#E4F0FA] lg:block">
          {/* Row 1: Live Occupancy (Wide Stage Right, flagship Selly moment) */}
          <ScrollReveal className="grid grid-cols-1 items-center gap-8 pb-14 lg:grid-cols-12 lg:gap-12 lg:pb-20">
            <div className="lg:col-span-5">
              <p className="text-xs font-bold text-[#0A699E]">
                {isEn ? "Live occupancy" : "Okupansi terkini"}
              </p>
              <h3 className="mt-2 text-2xl leading-[1.2] font-bold tracking-[-0.02em] text-selat-navy sm:text-[28px]">
                {isEn
                  ? "Know what it's like before you go."
                  : "Tahu kondisinya sebelum berangkat."}
              </h3>
              <p className="mt-3 text-sm leading-[1.7] font-medium text-selat-muted sm:text-[15px]">
                {isEn
                  ? "See how busy a study space is before you walk over. Occupancy numbers refresh regularly, straight from devices on campus."
                  : "Lihat seberapa ramai sebuah ruang belajar sebelum kamu berjalan ke sana. Angka keterisian diperbarui berkala langsung dari perangkat lokal kampus."}
              </p>
            </div>
            <div className="lg:col-span-7">
              <LiveOccupancyPreview paused={false} />
            </div>
          </ScrollReveal>

          {/* Row 2: Smart Discovery (Flipped: Preview Left, Copy Right) */}
          <ScrollReveal className="grid grid-cols-1 items-center gap-8 py-14 lg:grid-cols-12 lg:gap-12 lg:py-20">
            <div className="order-last lg:order-first lg:col-span-7">
              <SmartDiscoveryPreview paused={false} />
            </div>
            <div className="lg:col-span-5">
              <p className="text-xs font-bold text-[#0A699E]">
                {isEn ? "Search and filters" : "Pencarian dan filter"}
              </p>
              <h3 className="mt-2 text-2xl leading-[1.2] font-bold tracking-[-0.02em] text-selat-navy sm:text-[28px]">
                {isEn
                  ? "Find a room that fits what you need."
                  : "Temukan ruang yang cocok dengan kebutuhanmu."}
              </h3>
              <p className="mt-3 text-sm leading-[1.7] font-medium text-selat-muted sm:text-[15px]">
                {isEn
                  ? "Need a quiet corner, plenty of power outlets, or a table for group work? Filter rooms by facilities, faculty, and how busy they are right now."
                  : "Butuh sudut tenang, banyak stopkontak, atau meja untuk diskusi kelompok? Saring daftar ruang berdasarkan fasilitas, fakultas, dan status ketersediaan saat ini."}
              </p>
            </div>
          </ScrollReveal>

          {/* Row 3: Space Comparison (Wide Side-by-Side Stage Right) */}
          <ScrollReveal className="grid grid-cols-1 items-center gap-8 py-14 lg:grid-cols-12 lg:gap-12 lg:py-20">
            <div className="lg:col-span-5">
              <p className="text-xs font-bold text-[#0A699E]">
                {isEn ? "Compare rooms" : "Bandingkan ruang"}
              </p>
              <h3 className="mt-2 text-2xl leading-[1.2] font-bold tracking-[-0.02em] text-selat-navy sm:text-[28px]">
                {isEn
                  ? "Clear options, quicker decisions."
                  : "Pilihan jelas, keputusan lebih cepat."}
              </h3>
              <p className="mt-3 text-sm leading-[1.7] font-medium text-selat-muted sm:text-[15px]">
                {isEn
                  ? "Put up to 3 study spaces side by side and compare how full they are, roughly how many seats are free, their facilities, and when they close."
                  : "Bandingkan sampai 3 ruang belajar secara berdampingan, mulai dari persentase keterisian, estimasi kursi kosong, fasilitas, hingga jam tutupnya."}
              </p>
            </div>
            <div className="lg:col-span-7">
              <SpaceComparisonPreview paused={false} />
            </div>
          </ScrollReveal>

          {/* Row 4: Personal Favorites (Flipped, Tighter 6/6 Balance) */}
          <ScrollReveal className="grid grid-cols-1 items-center gap-8 py-14 lg:grid-cols-12 lg:gap-12 lg:py-20">
            <div className="order-last lg:order-first lg:col-span-6">
              <PersonalFavoritesPreview paused={false} />
            </div>
            <div className="lg:col-span-5 lg:col-start-8">
              <p className="text-xs font-bold text-[#0A699E]">
                {isEn ? "Saved rooms" : "Ruang favorit"}
              </p>
              <h3 className="mt-2 text-2xl leading-[1.2] font-bold tracking-[-0.02em] text-selat-navy sm:text-[28px]">
                {isEn
                  ? "Your go-to spots, always within reach."
                  : "Tempat andalanmu selalu dalam jangkauan."}
              </h3>
              <p className="mt-3 text-sm leading-[1.7] font-medium text-selat-muted sm:text-[15px]">
                {isEn
                  ? "Save your regular study spaces so that whenever you're ready to study again, you can check how they look right now without searching all over again."
                  : "Simpan ruang belajar langgananmu ke daftar favorit agar setiap kali mau belajar lagi, kamu bisa langsung melihat kondisi terkininya tanpa mencari ulang."}
              </p>
            </div>
          </ScrollReveal>

          {/* Row 5: Space Information (Crisp Editorial Detail Sheet Right) */}
          <ScrollReveal className="grid grid-cols-1 items-center gap-8 pt-14 lg:grid-cols-12 lg:gap-12 lg:pt-20">
            <div className="lg:col-span-5">
              <p className="text-xs font-bold text-[#0A699E]">
                {isEn ? "Complete room info" : "Informasi ruang lengkap"}
              </p>
              <h3 className="mt-2 text-2xl leading-[1.2] font-bold tracking-[-0.02em] text-selat-navy sm:text-[28px]">
                {isEn
                  ? "No more surprises when you get there."
                  : "Tidak ada lagi kejutan saat tiba di lokasi."}
              </h3>
              <p className="mt-3 text-sm leading-[1.7] font-medium text-selat-muted sm:text-[15px]">
                {isEn
                  ? "Get every detail before you visit: opening hours (WIB), floor, seat capacity, facilities, and the faculty's student-ID entry rules."
                  : "Kenali setiap detail ruang sebelum berkunjung, termasuk jam buka WIB, lokasi lantai, kapasitas kursi, fasilitas, dan aturan masuk KTM dari pengelola fakultas."}
              </p>
            </div>
            <div className="lg:col-span-7">
              <SpaceInformationPreview paused={false} />
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
