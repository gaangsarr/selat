"use client";

import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Lock,
  Sparkles,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getActiveSegments } from "@/lib/status-engine";
import { useLanguage } from "@/lib/i18n/language-context";
import { roomStatusLabel } from "@/lib/i18n/labels";
import type { RoomStatus } from "@/lib/types";

interface StatusStyleConfig {
  label: string;
  shortLegend: string;
  shortLegendEn: string;
  bgClass: string;
  fgClass: string;
  borderClass: string;
  barColor: string;
  dotColor: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

export const ROOM_STATUS_CONFIG: Record<RoomStatus, StatusStyleConfig> = {
  Kosong: {
    label: "Kosong",
    shortLegend: "0%",
    shortLegendEn: "0%",
    bgClass: "bg-[#DDF3FD]",
    fgClass: "text-[#0A699E]",
    borderClass: "border-[#B4E1FA]",
    barColor: "#3E95DB",
    dotColor: "#0C7BB8",
    Icon: Sparkles,
  },
  Sepi: {
    label: "Sepi",
    shortLegend: "1-49%",
    shortLegendEn: "1-49%",
    bgClass: "bg-[#E3F6EE]",
    fgClass: "text-[#146343]",
    borderClass: "border-[#B8E8D4]",
    barColor: "#239B68",
    dotColor: "#1F8A5C",
    Icon: CheckCircle2,
  },
  Ramai: {
    label: "Ramai",
    shortLegend: "50-84%",
    shortLegendEn: "50-84%",
    bgClass: "bg-[#FFF4D6]",
    fgClass: "text-[#7A4E00]",
    borderClass: "border-[#F7DC9C]",
    barColor: "#E59400",
    dotColor: "#D98600",
    Icon: Users,
  },
  Penuh: {
    label: "Penuh",
    shortLegend: "85-100%",
    shortLegendEn: "85-100%",
    bgClass: "bg-[#FDECEC]",
    fgClass: "text-[#B4232E]",
    borderClass: "border-[#F8C6CA]",
    barColor: "#D9383E",
    dotColor: "#C92D33",
    Icon: AlertCircle,
  },
  "Tidak Ada Data Terkini": {
    label: "Tidak Ada Data Terkini",
    shortLegend: "> 15 menit",
    shortLegendEn: "> 15 min old",
    bgClass: "bg-[#EEF2F6]",
    fgClass: "text-[#475569]",
    borderClass: "border-[#CBD5E1]",
    barColor: "#94A3B8",
    dotColor: "#64748B",
    Icon: Clock,
  },
  Tutup: {
    label: "Tutup",
    shortLegend: "di luar jam buka",
    shortLegendEn: "outside opening hours",
    bgClass: "bg-[#EDF1F5]",
    fgClass: "text-[#3D4A6A]",
    borderClass: "border-[#CBD5E1]",
    barColor: "#94A3B8",
    dotColor: "#475577",
    Icon: Lock,
  },
};

export function StatusBadge({
  status,
  size = "md",
  className,
}: {
  status: RoomStatus;
  size?: "sm" | "md";
  className?: string;
}) {
  const { language } = useLanguage();
  const cfg = ROOM_STATUS_CONFIG[status] ?? ROOM_STATUS_CONFIG["Tidak Ada Data Terkini"];
  const Icon = cfg.Icon;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold tracking-tight",
        size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1 text-xs sm:text-[13px]",
        cfg.bgClass,
        cfg.fgClass,
        cfg.borderClass,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{roomStatusLabel(cfg.label as RoomStatus, language)}</span>
    </span>
  );
}

export function OccupancyBar({
  status,
  occupancyPct,
  className,
}: {
  status: RoomStatus;
  occupancyPct: number | null;
  className?: string;
}) {
  const { language, tr } = useLanguage();
  const cfg = ROOM_STATUS_CONFIG[status];
  const isInactive =
    status === "Tutup" ||
    status === "Tidak Ada Data Terkini" ||
    occupancyPct === null;

  const clampedWidth = isInactive
    ? 0
    : status === "Kosong"
      ? 4
      : Math.min(100, Math.max(6, occupancyPct));

  return (
    <div
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-[#E8F1F8]",
        isInactive && "border border-dashed border-[#CBD5E1] bg-[#F1F5F9]",
        className
      )}
      role="progressbar"
      aria-label={`${tr("Tingkat keterisian ruang", "Room occupancy")}: ${
        occupancyPct !== null
          ? `${occupancyPct}%`
          : roomStatusLabel(cfg.label as RoomStatus, language)
      }`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={occupancyPct ?? 0}
    >
      {!isInactive && (
        <div
          className="h-full rounded-full transition-[width] duration-300 ease-out"
          style={{
            width: `${clampedWidth}%`,
            backgroundColor: cfg.barColor,
          }}
        />
      )}
    </div>
  );
}

export function SegmentedOccupancyMeter({
  status,
  className,
}: {
  status: RoomStatus;
  className?: string;
}) {
  const cfg = ROOM_STATUS_CONFIG[status];
  const activeCount = getActiveSegments(status);

  return (
    <div
      className={cn("grid grid-cols-4 gap-1.5", className)}
      aria-hidden="true"
    >
      {[1, 2, 3, 4].map((seg) => {
        const isActive = seg <= activeCount;
        return (
          <div
            key={seg}
            className="h-2 rounded-full transition-colors duration-200"
            style={{
              backgroundColor: isActive ? cfg.barColor : "#E5EFF7",
            }}
          />
        );
      })}
    </div>
  );
}
