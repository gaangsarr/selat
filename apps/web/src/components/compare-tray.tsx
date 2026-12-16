"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Columns2, X } from "lucide-react";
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
      className="fixed right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 z-30 mx-auto max-w-3xl md:right-6 md:bottom-6 md:left-6"
    >
      <div className="flex flex-col gap-3 rounded-2xl bg-[#1E2B4F] px-4 py-3.5 text-white shadow-[0_16px_36px_-8px_rgba(30,43,79,0.45)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#BFE6FA]">
            <Columns2 className="h-4 w-4 shrink-0" aria-hidden />
            <span>
              {tr(
                `${selectedRooms.length} dari maks. 3 ruang dipilih`,
                `${selectedRooms.length} of 3 rooms selected`
              )}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {selectedRooms.map((room) => (
              <span
                key={room.id}
                className="inline-flex items-center gap-1 rounded-lg bg-white/14 px-2.5 py-1 text-xs font-semibold text-white"
              >
                <span className="max-w-[150px] truncate">{room.name}</span>
                <button
                  type="button"
                  onClick={() => toggleCompare(room.id)}
                  aria-label={tr(`Batal pilih ${room.name}`, `Deselect ${room.name}`)}
                  className="ml-0.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-white/20"
                >
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-3 text-xs font-semibold text-white/85 transition-colors hover:bg-white/12 hover:text-white"
          >
            {tr("Batalkan pilihan", "Clear selection")}
          </button>
          <Link
            href="/bandingkan"
            className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
          >
            <span>{tr("Bandingkan sekarang", "Compare now")}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </aside>
  );
}
