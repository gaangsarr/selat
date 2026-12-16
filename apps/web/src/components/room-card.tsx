"use client";

import React from "react";
import Link from "next/link";
import { Bookmark, Check, Columns2, MapPin } from "lucide-react";
import { OccupancyBar, StatusBadge } from "@/components/status-badge";
import { useSelat } from "@/context/selat-context";
import { useLanguage } from "@/lib/i18n/language-context";
import {
  facilityLabel,
  formatRoomFreshnessLabel,
  peopleCount,
} from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";
import type { Room } from "@/lib/types";

export function RoomCard({ room }: { room: Room }) {
  const {
    session,
    isInCompare,
    toggleCompare,
    canCompareRoom,
    isFavorite,
    toggleFavorite,
    canFavoriteRoom,
  } = useSelat();
  const { language, tr } = useLanguage();
  const inCompare = isInCompare(room.id);
  const savedFav = isFavorite(room.id);
  const showFavoriteButton =
    session.mode !== "student" || canFavoriteRoom(room) || savedFav;
  const showCompareButton =
    session.mode !== "student" || canCompareRoom(room) || inCompare;

  const isClosed = room.status === "Tutup";
  const isStale = room.status === "Tidak Ada Data Terkini";

  return (
    <article
      className={cn(
        "selat-card group relative flex cursor-pointer flex-col justify-between rounded-[20px] p-5 transition-all duration-150 hover:border-selat-border-strong active:scale-[0.995] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-[#0C7BB8]",
        inCompare && "ring-2 ring-[#0C7BB8]"
      )}
    >
      {/* Top Row: Title + Status Badge */}
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <Link
              href={`/ruang/${room.id}`}
              className="block rounded-md after:absolute after:inset-0 after:z-0 after:rounded-[20px] after:content-[''] focus-visible:outline-none"
            >
              <h3 className="truncate text-base font-bold tracking-tight text-selat-navy transition-colors group-hover:text-selat-link sm:text-[17px]">
                {room.name}
              </h3>
            </Link>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-selat-muted">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-selat-subtle" aria-hidden />
              <span className="truncate">
                {room.building_location},{" "}
                <span className="font-semibold text-selat-navy">
                  {room.faculty_short_name}
                </span>
              </span>
            </p>
          </div>

          <StatusBadge status={room.status} size="sm" />
        </div>

        {/* Occupancy Number & Capacity Row */}
        <div className="mt-4 flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            {isClosed ? (
              <span className="text-lg font-extrabold text-selat-muted">
                {tr("Tutup", "Closed")}
              </span>
            ) : isStale || room.occupancy_count === null ? (
              <>
                <span className="text-xl font-extrabold text-selat-muted">
                  --
                </span>
                <span className="text-sm font-semibold text-selat-subtle">
                  / {peopleCount(room.capacity, language)}
                </span>
              </>
            ) : (
              <>
                <span className="text-xl font-extrabold tracking-tight text-selat-navy">
                  {peopleCount(room.occupancy_count, language)}
                </span>
                <span className="text-sm font-semibold text-selat-muted">
                  / {room.capacity}
                </span>
              </>
            )}
          </div>

          <span className="text-xs font-medium text-selat-subtle">
            {formatRoomFreshnessLabel(room, language)}
          </span>
        </div>

        {/* Progress Bar */}
        <OccupancyBar
          status={room.status}
          occupancyPct={room.occupancy_pct}
          className="mt-2.5"
        />
      </div>

      {/* Bottom Row: Facility Preview + Detail Link + Action Buttons (>= 44px touch targets) */}
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EBF3FA] pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {room.facilities.slice(0, 3).map((fac) => (
            <span
              key={fac}
              className="rounded-lg bg-[#F1F8FD] px-2 py-0.5 text-[11px] font-semibold text-selat-muted"
            >
              {facilityLabel(fac, language)}
            </span>
          ))}
          {room.facilities.length > 3 && (
            <span className="text-[11px] font-semibold text-selat-subtle">
              +{room.facilities.length - 3}
            </span>
          )}
        </div>

        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {showFavoriteButton && (
            <button
              type="button"
              onClick={() => void toggleFavorite(room)}
              aria-pressed={savedFav}
              aria-label={
                savedFav
                  ? tr(
                      `Hapus ${room.name} dari favorit`,
                      `Remove ${room.name} from saved rooms`
                    )
                  : tr(
                      `Simpan ${room.name} ke favorit`,
                      `Save ${room.name}`
                    )
              }
              title={
                savedFav
                  ? tr("Tersimpan di Favorit", "Saved")
                  : tr("Simpan ke Favorit", "Save room")
              }
              className={cn(
                "inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border transition-colors",
                savedFav
                  ? "border-[#B4E1FA] bg-[#DDF3FD] text-[#0A699E]"
                  : "border-transparent bg-transparent text-selat-muted hover:bg-[#F1F8FD] hover:text-selat-navy"
              )}
            >
              <Bookmark
                className={cn("h-4 w-4", savedFav && "fill-current")}
                aria-hidden
              />
            </button>
          )}

          {showCompareButton && (
            <button
              type="button"
              onClick={() => toggleCompare(room.id)}
              aria-pressed={inCompare}
              aria-label={
                inCompare
                  ? tr(
                      `Hapus ${room.name} dari perbandingan`,
                      `Remove ${room.name} from comparison`
                    )
                  : tr(
                      `Tambahkan ${room.name} ke perbandingan`,
                      `Add ${room.name} to comparison`
                    )
              }
              title={
                inCompare
                  ? tr("Dipilih untuk dibandingkan", "Selected for comparison")
                  : tr("Bandingkan ruang", "Compare rooms")
              }
              className={cn(
                "inline-flex h-11 min-w-[44px] cursor-pointer items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                inCompare
                  ? "border-[#0C7BB8] bg-[#0C7BB8] text-white"
                  : "border-selat-border bg-[#F7FBFE] text-selat-navy hover:bg-[#EBF6FD]"
              )}
            >
              {inCompare ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <Columns2 className="h-4 w-4" aria-hidden />
              )}
              <span className="hidden sm:inline">
                {inCompare ? tr("Dipilih", "Selected") : tr("Bandingkan", "Compare")}
              </span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
