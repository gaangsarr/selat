"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2, X } from "lucide-react";
import { OccupancyBar, StatusBadge } from "@/components/status-badge";
import { useSelat } from "@/context/selat-context";
import { formatRoomFreshness } from "@/lib/status-engine";

export default function ComparePage() {
  const router = useRouter();
  const { rooms, isHydrated, session, compareIds, toggleCompare, clearCompare } =
    useSelat();

  useEffect(() => {
    if (isHydrated && session.mode !== "student") {
      router.replace("/masuk?next=/bandingkan");
    }
  }, [isHydrated, router, session.mode]);

  if (!isHydrated || session.mode !== "student") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-6">
        <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]" />
      </div>
    );
  }

  const selectedRooms = compareIds
    .map((id) => rooms.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  const candidateRooms = rooms
    .filter((r) => !compareIds.includes(r.id))
    .slice(0, 6);

  return (
    <div className="selat-hero-gradient min-h-[420px] md:-mt-20 md:pt-20">
      <div className="mx-auto max-w-[1280px] px-4 pt-5 sm:px-6 sm:pt-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2 text-sm font-semibold text-selat-link hover:bg-[#EBF6FD]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span>Kembali ke Beranda</span>
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-selat-navy sm:text-[28px]">
            Bandingkan ruang belajar
          </h1>
          <p className="mt-1 text-sm font-medium text-selat-muted">
            Bandingkan sampai 3 ruang secara berdampingan sebelum berangkat.
          </p>
        </div>

        {selectedRooms.length > 0 && (
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-semibold text-selat-muted hover:bg-[#FDECEC] hover:text-[#B4232E]"
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            <span>Kosongkan perbandingan</span>
          </button>
        )}
      </div>

      {selectedRooms.length === 0 ? (
        <section className="mt-6">
          <div className="selat-card mx-auto flex max-w-xl flex-col items-center rounded-3xl p-8 text-center">
            <Image
              src="/brand/sely-lambai.svg"
              alt="Maskot Sely mengajak memilih ruang"
              width={118}
              height={130}
            />
            <h2 className="mt-3 text-lg font-extrabold text-selat-navy">
              Belum ada ruang yang dipilih
            </h2>
            <p className="mt-1 text-sm font-medium text-selat-muted">
              Pilih 2 sampai 3 ruang dari daftar di bawah atau dari halaman
              Beranda untuk membandingkan kepadatan, jam buka, dan fasilitas.
            </p>
            <Link
              href="/"
              className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              Pilih ruang di Beranda
            </Link>
          </div>

          {candidateRooms.length > 0 && (
            <div className="mt-8">
              <h3 className="text-sm font-extrabold text-selat-navy">
                Tambah cepat ruang populer
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {candidateRooms.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => toggleCompare(room.id)}
                    className="selat-card flex min-h-[60px] cursor-pointer items-center justify-between gap-3 rounded-2xl p-4 text-left transition-colors hover:border-selat-border-strong"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-selat-navy">
                        {room.name}
                      </p>
                      <p className="truncate text-xs font-medium text-selat-muted">
                        {room.faculty_short_name} · {room.building_location}
                      </p>
                    </div>
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF6FD] text-[#0A699E]">
                      <Plus className="h-4 w-4" aria-hidden />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Quick Add Chip Strip when < 3 rooms selected */}
          {selectedRooms.length < 3 && candidateRooms.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-[#9BCBEB] bg-white/80 p-3.5">
              <span className="text-xs font-bold text-selat-navy">
                Tambah ruang ({3 - selectedRooms.length} slot tersisa):
              </span>
              {candidateRooms.slice(0, 4).map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => toggleCompare(cand.id)}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-selat-border bg-[#F7FBFE] px-3 py-1 text-xs font-semibold text-selat-navy hover:bg-[#EBF6FD]"
                >
                  <Plus className="h-3.5 w-3.5 text-[#0C7BB8]" aria-hidden />
                  <span>{cand.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Desktop Comparison Matrix (>= 768px, exact Figma DT-04 rows) */}
          <div className="selat-card mt-6 hidden overflow-hidden rounded-3xl md:block">
            <div
              className="grid border-b border-[#EBF3FA] bg-[#F7FBFE]"
              style={{
                gridTemplateColumns: `210px repeat(${selectedRooms.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="p-5 text-xs font-bold text-selat-subtle">
                Parameter Ruang
              </div>
              {selectedRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex items-start justify-between gap-2 border-l border-[#EBF3FA] p-5"
                >
                  <div className="min-w-0">
                    <span className="rounded-md bg-[#EBF6FD] px-2 py-0.5 text-[11px] font-bold text-[#0A699E]">
                      {room.faculty_short_name}
                    </span>
                    <Link
                      href={`/ruang/${room.id}`}
                      className="mt-1.5 block truncate text-base font-extrabold text-selat-navy hover:text-selat-link"
                    >
                      {room.name}
                    </Link>
                    <p className="mt-0.5 truncate text-xs font-medium text-selat-muted">
                      {room.building_location}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCompare(room.id)}
                    aria-label={`Keluarkan ${room.name} dari perbandingan`}
                    className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-[#FDECEC] hover:text-[#B4232E]"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              ))}
            </div>

            {/* Baris 1: Status */}
            <div
              className="grid border-b border-[#EDF1F5]"
              style={{
                gridTemplateColumns: `210px repeat(${selectedRooms.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="p-5 text-sm font-bold text-selat-navy">
                Status
              </div>
              {selectedRooms.map((room) => (
                <div
                  key={room.id}
                  className="border-l border-[#EDF1F5] p-5"
                >
                  <StatusBadge status={room.status} />
                </div>
              ))}
            </div>

            {/* Baris 2: Orang */}
            <div
              className="grid border-b border-[#EDF1F5]"
              style={{
                gridTemplateColumns: `210px repeat(${selectedRooms.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="p-5 text-sm font-bold text-selat-navy">
                Orang
              </div>
              {selectedRooms.map((room) => (
                <div
                  key={room.id}
                  className="border-l border-[#EDF1F5] p-5"
                >
                  <p className="text-base font-extrabold text-selat-navy">
                    {room.status === "Tutup"
                      ? "Tutup"
                      : room.occupancy_count !== null
                        ? `${room.occupancy_count} / ${room.capacity} orang (${room.occupancy_pct}%)`
                        : `-- / ${room.capacity} orang`}
                  </p>
                  <OccupancyBar
                    status={room.status}
                    occupancyPct={room.occupancy_pct}
                    className="mt-2 max-w-[220px]"
                  />
                </div>
              ))}
            </div>

            {/* Baris 3: Diperbarui */}
            <div
              className="grid border-b border-[#EDF1F5]"
              style={{
                gridTemplateColumns: `210px repeat(${selectedRooms.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="p-5 text-sm font-bold text-selat-navy">
                Diperbarui
              </div>
              {selectedRooms.map((room) => (
                <div
                  key={room.id}
                  className="border-l border-[#EDF1F5] p-5 text-sm font-semibold text-selat-muted"
                >
                  {formatRoomFreshness(room)}
                </div>
              ))}
            </div>

            {/* Baris 4: Jam buka hari ini */}
            <div
              className="grid border-b border-[#EDF1F5]"
              style={{
                gridTemplateColumns: `210px repeat(${selectedRooms.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="p-5 text-sm font-bold text-selat-navy">
                Jam buka hari ini
              </div>
              {selectedRooms.map((room) => (
                <div
                  key={room.id}
                  className="border-l border-[#EDF1F5] p-5 text-sm font-semibold text-selat-navy"
                >
                  {room.today_hours_label || "08.00 - 20.00"}
                </div>
              ))}
            </div>

            {/* Baris 5: Fasilitas */}
            <div
              className="grid border-b border-[#EDF1F5]"
              style={{
                gridTemplateColumns: `210px repeat(${selectedRooms.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="p-5 text-sm font-bold text-selat-navy">
                Fasilitas
              </div>
              {selectedRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex flex-wrap gap-1.5 border-l border-[#EDF1F5] p-5"
                >
                  {room.facilities.map((fac) => (
                    <span
                      key={fac}
                      className="rounded-lg bg-[#F1F8FD] px-2.5 py-1 text-xs font-semibold text-selat-navy"
                    >
                      {fac}
                    </span>
                  ))}
                </div>
              ))}
            </div>

            {/* Baris 6: Akses */}
            <div
              className="grid"
              style={{
                gridTemplateColumns: `210px repeat(${selectedRooms.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="p-5 text-sm font-bold text-selat-navy">
                Akses
              </div>
              {selectedRooms.map((room) => (
                <div
                  key={room.id}
                  className="border-l border-[#EDF1F5] p-5"
                >
                  <p className="text-xs font-bold text-selat-navy">
                    {room.allowed_roles.join(", ")}
                  </p>
                  <p className="mt-1 text-xs font-medium text-selat-muted">
                    {room.access_method}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Mobile comparison cards (< 768px) */}
          <div className="mt-5 space-y-4 md:hidden">
            {selectedRooms.map((room) => (
              <article
                key={room.id}
                className="selat-card rounded-3xl p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-md bg-[#EBF6FD] px-2 py-0.5 text-[11px] font-bold text-[#0A699E]">
                      {room.faculty_short_name}
                    </span>
                    <Link
                      href={`/ruang/${room.id}`}
                      className="mt-1 block text-lg font-extrabold text-selat-navy"
                    >
                      {room.name}
                    </Link>
                    <p className="text-xs font-medium text-selat-muted">
                      {room.building_location}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCompare(room.id)}
                    aria-label={`Hapus ${room.name} dari perbandingan`}
                    className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-[#FDECEC] hover:text-[#B4232E]"
                  >
                    <X className="h-5 w-5" aria-hidden />
                  </button>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <StatusBadge status={room.status} size="sm" />
                  <span className="text-xs font-semibold text-selat-subtle">
                    {formatRoomFreshness(room)}
                  </span>
                </div>

                <div className="mt-3">
                  <p className="text-base font-extrabold text-selat-navy">
                    {room.status === "Tutup"
                      ? "Tutup"
                      : room.occupancy_count !== null
                        ? `${room.occupancy_count} / ${room.capacity} orang (${room.occupancy_pct}%)`
                        : `-- / ${room.capacity} orang`}
                  </p>
                  <OccupancyBar
                    status={room.status}
                    occupancyPct={room.occupancy_pct}
                    className="mt-2"
                  />
                </div>

                <dl className="mt-4 space-y-2.5 border-t border-[#EBF3FA] pt-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="font-semibold text-selat-muted">
                      Jam buka hari ini
                    </dt>
                    <dd className="font-bold text-selat-navy">
                      {room.today_hours_label || "08.00 - 20.00"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="font-semibold text-selat-muted">Akses</dt>
                    <dd className="text-right font-bold text-selat-navy">
                      {room.allowed_roles.join(", ")}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-selat-muted">
                      Fasilitas
                    </dt>
                    <dd className="mt-1.5 flex flex-wrap gap-1.5">
                      {room.facilities.map((fac) => (
                        <span
                          key={fac}
                          className="rounded-lg bg-[#F1F8FD] px-2 py-0.5 text-[11px] font-semibold text-selat-navy"
                        >
                          {fac}
                        </span>
                      ))}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>

          <p className="mt-4 text-xs font-medium text-selat-subtle">
            Semua angka adalah kondisi terkini.
          </p>
        </>
      )}
      </div>
    </div>
  );
}
