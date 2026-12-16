"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Columns2, X } from "lucide-react";
import { useSelat } from "@/context/selat-context";
import { useLanguage } from "@/lib/i18n/language-context";

export function CompareTray() {
  const pathname = usePathname();
  const { rooms, compareIds, toggleCompare, clearCompare, canCompareRoom } =
    useSelat();
  const { tr } = useLanguage();

  if (compareIds.length === 0 || pathname.startsWith("/bandingkan")) {
    return null;
  }

  const selectedRooms = compareIds
    .map((id) => rooms.find((r) => r.id === id))
    .filter(
      (r): r is NonNullable<typeof r> => r !== undefined && canCompareRoom(r)
    );

  if (selectedRooms.length === 0) {
    return null;
  }

  return (
    <aside
      aria-label={tr("Bilah perbandingan ruang", "Room comparison bar")}
      className="fixed right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 z-30 mx-auto max-w-3xl md:right-6 md:bottom-5 md:left-6"
    >
      <div className="rounded-2xl border border-[#8CC9EE] bg-white/95 px-3.5 py-2.5 text-selat-navy shadow-[0_12px_30px_-8px_rgba(12,123,184,0.22),0_2px_6px_rgba(30,43,79,0.06)] backdrop-blur-md sm:px-4 sm:py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          {/* Header + Actions on mobile (1 compact row), Info + Chips on desktop */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-[#0A699E]">
                <Columns2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="sm:hidden">
                  {tr(
                    `${selectedRooms.length}/3 ruang dipilih`,
                    `${selectedRooms.length}/3 selected`
                  )}
                </span>
                <span className="hidden sm:inline">
                  {tr(
                    `${selectedRooms.length} dari maks. 3 ruang dipilih`,
                    `${selectedRooms.length} of 3 rooms selected`
                  )}
                </span>
              </div>

              {/* Mobile inline actions (saves vertical height) */}
              <div className="flex shrink-0 items-center gap-1 sm:hidden">
                <button
                  type="button"
                  onClick={clearCompare}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-2.5 text-xs font-semibold text-selat-muted transition-colors hover:bg-[#FDECEC] hover:text-[#B4232E]"
                >
                  {tr("Batal", "Clear")}
                </button>
                <Link
                  href="/bandingkan"
                  className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-3.5 text-xs font-bold text-white"
                >
                  {tr("Bandingkan", "Compare")}
                </Link>
              </div>
            </div>

            {/* Single-row scrollable chips on mobile, wrapped on desktop */}
            <div className="mt-1.5 flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {selectedRooms.map((room) => (
                <span
                  key={room.id}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CBE7FA] bg-[#EEF7FD] py-0.5 pr-1 pl-2 text-[11px] font-semibold text-selat-navy sm:text-xs"
                >
                  <span className="max-w-[125px] truncate sm:max-w-[160px]">
                    {room.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleCompare(room.id)}
                    aria-label={tr(
                      `Batal pilih ${room.name}`,
                      `Deselect ${room.name}`
                    )}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-selat-muted transition-colors hover:bg-[#D9EEFB] hover:text-[#B4232E]"
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Desktop actions */}
          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={clearCompare}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-3 text-xs font-semibold text-selat-muted transition-colors hover:bg-[#FDECEC] hover:text-[#B4232E]"
            >
              {tr("Batalkan", "Clear")}
            </button>
            <Link
              href="/bandingkan"
              className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-bold text-white"
            >
              {tr("Bandingkan sekarang", "Compare now")}
            </Link>
          </div>
        </div>
      </div>
    </aside>
  );
}
