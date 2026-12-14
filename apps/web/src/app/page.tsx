"use client";

import React, { useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  Building2,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { HeroSlider } from "@/components/hero-slider";
import { RoomCard } from "@/components/room-card";
import { ROOM_STATUS_CONFIG } from "@/components/status-badge";
import { useSelat } from "@/context/selat-context";
import { cn } from "@/lib/utils";
import type { RoomStatus } from "@/lib/types";

type StatusBucket = "all" | "quiet" | "busy" | "inactive" | RoomStatus;

const LEGEND_STATUSES: RoomStatus[] = [
  "Kosong",
  "Sepi",
  "Ramai",
  "Penuh",
  "Tidak Ada Data Terkini",
  "Tutup",
];

export default function HomePage() {
  const {
    faculties,
    rooms,
    summary,
    isLoading,
    error,
    refreshRooms,
  } = useSelat();

  const [searchInput, setSearchInput] = useState<string>("");
  const [appliedQuery, setAppliedQuery] = useState<string>("");
  const [selectedFaculty, setSelectedFaculty] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<StatusBucket>("all");

  const listSectionRef = useRef<HTMLElement | null>(null);

  function handleJumpToRooms(onlyQuiet = false) {
    if (onlyQuiet) {
      setSelectedStatus("quiet");
    }
    listSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  }

  function resetAllFilters() {
    setSearchInput("");
    setAppliedQuery("");
    setSelectedFaculty("all");
    setSelectedStatus("all");
  }

  const activeQuery = (searchInput.trim() || appliedQuery).toLowerCase();

  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      if (selectedFaculty !== "all" && room.faculty_slug !== selectedFaculty) {
        return false;
      }

      if (selectedStatus === "quiet") {
        if (room.status !== "Kosong" && room.status !== "Sepi") return false;
      } else if (selectedStatus === "busy") {
        if (room.status !== "Ramai" && room.status !== "Penuh") return false;
      } else if (selectedStatus === "inactive") {
        if (
          room.status !== "Tutup" &&
          room.status !== "Tidak Ada Data Terkini"
        ) {
          return false;
        }
      } else if (selectedStatus !== "all" && room.status !== selectedStatus) {
        return false;
      }

      if (activeQuery) {
        const haystack = [
          room.name,
          room.building_location,
          room.faculty_name,
          room.faculty_short_name,
          ...room.facilities,
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(activeQuery)) {
          return false;
        }
      }

      return true;
    });
  }, [activeQuery, rooms, selectedFaculty, selectedStatus]);

  const hasActiveFilter =
    Boolean(activeQuery) ||
    selectedFaculty !== "all" ||
    selectedStatus !== "all";

  return (
    <div>
      {/* Sky Hero Section + Floating Search Bar */}
      <div className="selat-hero-gradient md:-mt-20 md:pt-20">
        <HeroSlider
          rooms={rooms}
          quietCount={summary.sepi_atau_kosong}
          onJumpToRooms={handleJumpToRooms}
        />

        {/* Floating Search Pill & 3-Column Summary Strip */}
        <div className="mx-auto max-w-[1320px] px-4 pb-6 sm:px-6">
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label="Cari ruang belajar"
            className="selat-card flex items-center gap-2 rounded-2xl p-2 transition-[border-color,box-shadow] focus-within:border-[#0C7BB8] focus-within:ring-2 focus-within:ring-[#0C7BB8]/25 sm:p-2.5"
          >
            <div className="relative flex flex-1 items-center">
              <Search
                className="pointer-events-none ml-3 h-5 w-5 shrink-0 text-selat-subtle"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setAppliedQuery("");
                }}
                placeholder="Cari ruang, gedung, atau lantai"
                aria-label="Cari ruang, gedung, atau lantai"
                className="min-h-[44px] w-full bg-transparent px-3 text-base font-medium text-selat-navy placeholder:text-selat-subtle/80 focus:outline-none focus-visible:!outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setAppliedQuery("");
                  }}
                  aria-label="Bersihkan kata pencarian"
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-subtle hover:bg-selat-input hover:text-selat-navy"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="selat-btn-primary inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              Cari
            </button>
          </form>

          {/* 3-Column Live Summary Card (Interactive bucket filters) */}
          <div
            className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
            aria-label="Ringkasan ketersediaan ruang kampus"
          >
            <button
              type="button"
              onClick={() =>
                setSelectedStatus((prev) =>
                  prev === "quiet" ? "all" : "quiet"
                )
              }
              aria-pressed={selectedStatus === "quiet"}
              className={cn(
                "flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all",
                selectedStatus === "quiet"
                  ? "border-[#146343] bg-[#E3F6EE] shadow-[0_6px_18px_-8px_rgba(20,99,67,0.32)] ring-2 ring-[#146343]/25"
                  : "border-selat-border/85 bg-white/92 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)] hover:border-[#8CC9EE] hover:bg-white"
              )}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full bg-[#1F8A5C]"
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-selat-navy">
                <strong className="font-extrabold">
                  {summary.sepi_atau_kosong}
                </strong>{" "}
                ruang sepi atau kosong
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setSelectedStatus((prev) => (prev === "busy" ? "all" : "busy"))
              }
              aria-pressed={selectedStatus === "busy"}
              className={cn(
                "flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all",
                selectedStatus === "busy"
                  ? "border-[#B46900] bg-[#FFF4D6] shadow-[0_6px_18px_-8px_rgba(180,105,0,0.28)] ring-2 ring-[#D98600]/25"
                  : "border-selat-border/85 bg-white/92 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)] hover:border-[#8CC9EE] hover:bg-white"
              )}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full bg-[#D98600]"
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-selat-navy">
                <strong className="font-extrabold">
                  {summary.ramai_atau_penuh}
                </strong>{" "}
                ruang ramai atau penuh
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setSelectedStatus((prev) =>
                  prev === "inactive" ? "all" : "inactive"
                )
              }
              aria-pressed={selectedStatus === "inactive"}
              className={cn(
                "flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all",
                selectedStatus === "inactive"
                  ? "border-[#3D4A6A] bg-[#EDF1F5] shadow-[0_6px_18px_-8px_rgba(61,74,106,0.25)] ring-2 ring-[#3D4A6A]/20"
                  : "border-selat-border/85 bg-white/92 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)] hover:border-[#8CC9EE] hover:bg-white"
              )}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full bg-[#64748B]"
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-selat-navy">
                <strong className="font-extrabold">
                  {summary.tutup_atau_tanpa_data}
                </strong>{" "}
                tutup atau tanpa data terkini
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Room Directory Section */}
      <section
        id="daftar-ruang"
        ref={listSectionRef}
        aria-labelledby="heading-daftar-ruang"
        className="mx-auto max-w-[1320px] scroll-mt-20 px-4 pt-3 sm:px-6"
      >
        {/* Filter Bar: Fixed 2-Row Layout (Zero Layout Shift) */}
        <div className="flex flex-col gap-3">
          {/* Row 1: Title + Faculty Selector & Reset */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="heading-daftar-ruang"
              className="text-lg font-extrabold tracking-tight text-selat-navy sm:text-xl"
            >
              {activeQuery
                ? `Hasil pencarian "${searchInput.trim() || appliedQuery}"`
                : "Daftar ruang belajar"}
            </h2>

            <div className="flex flex-wrap items-center gap-2.5">
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-selat-border/80 bg-white px-3.5 text-xs font-semibold text-selat-link transition-colors hover:border-selat-border-strong hover:bg-[#EBF6FD]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  <span>Reset filter</span>
                </button>
              )}

              <div className="relative flex shrink-0 items-center">
                <Building2
                  className="pointer-events-none absolute left-3.5 h-4 w-4 text-selat-muted"
                  aria-hidden="true"
                />
                <select
                  aria-label="Filter berdasarkan fakultas"
                  value={selectedFaculty}
                  onChange={(e) => setSelectedFaculty(e.target.value)}
                  className="min-h-[44px] cursor-pointer rounded-xl border border-selat-border bg-white pr-9 pl-9 text-sm font-semibold text-selat-navy shadow-2xs hover:border-selat-border-strong"
                >
                  <option value="all">Semua fakultas</option>
                  {faculties.map((fac) => (
                    <option key={fac.id} value={fac.slug}>
                      {fac.short_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Row 2: Interactive Status Legend Chips (Single Clean Row on Desktop) */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            aria-label="Keterangan dan filter status ruang"
          >
            {LEGEND_STATUSES.map((st) => {
              const cfg = ROOM_STATUS_CONFIG[st];
              const active = selectedStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() =>
                    setSelectedStatus((prev) => (prev === st ? "all" : st))
                  }
                  aria-pressed={active}
                  className={cn(
                    "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all",
                    active
                      ? `${cfg.bgClass} ${cfg.fgClass} ${cfg.borderClass} ring-1 ring-current`
                      : "border-selat-border/80 bg-white text-selat-muted hover:border-selat-border-strong hover:text-selat-navy"
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: cfg.dotColor }}
                    aria-hidden="true"
                  />
                  <span>{cfg.label}</span>
                  <span className="text-[11px] opacity-80">
                    {cfg.shortLegend}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Loading, Error, Empty, or Live Room Cards Grid (R-27) */}
        <div className="mt-5">
          {isLoading ? (
            <div
              aria-live="polite"
              aria-busy="true"
              className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
            >
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <div
                  key={idx}
                  className="selat-card h-[196px] animate-pulse rounded-[20px] p-5"
                >
                  <div className="flex justify-between gap-3">
                    <div className="h-5 w-44 rounded-lg bg-[#E4F0FA]" />
                    <div className="h-6 w-20 rounded-full bg-[#E4F0FA]" />
                  </div>
                  <div className="mt-3 h-3.5 w-36 rounded-md bg-[#EEF5FB]" />
                  <div className="mt-6 h-6 w-28 rounded-lg bg-[#E4F0FA]" />
                  <div className="mt-3 h-2 w-full rounded-full bg-[#EEF5FB]" />
                  <div className="mt-5 flex justify-between pt-3">
                    <div className="h-6 w-28 rounded-lg bg-[#EEF5FB]" />
                    <div className="h-9 w-24 rounded-xl bg-[#E4F0FA]" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="selat-card mx-auto flex max-w-lg flex-col items-center rounded-3xl p-8 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECEC] text-[#B4232E]">
                <AlertTriangle className="h-6 w-6" aria-hidden />
              </div>
              <h3 className="mt-4 text-lg font-extrabold text-selat-navy">
                Data ruang belum dapat dimuat
              </h3>
              <p className="mt-1.5 text-sm font-medium text-selat-muted">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void refreshRooms()}
                className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                <RefreshCw className="h-4 w-4" aria-hidden />
                <span>Muat ulang sekarang</span>
              </button>
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="selat-card mx-auto flex max-w-lg flex-col items-center rounded-3xl p-8 text-center">
              <Image
                src="/brand/sely-kedip.svg"
                alt="Maskot Sely mencari ruang"
                width={108}
                height={117}
              />
              <h3 className="mt-3 text-lg font-extrabold text-selat-navy">
                Tidak ada ruang yang cocok dengan filter ini
              </h3>
              <p className="mt-1 text-sm font-medium text-selat-muted">
                Coba gunakan kata kunci gedung atau fakultas lain, atau tampilkan
                kembali seluruh ruang belajar kampus.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                <RotateCcw className="h-4 w-4" aria-hidden />
                <span>Tampilkan semua ruang</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredRooms.map((room) => (
                <RoomCard key={room.id} room={room} />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
