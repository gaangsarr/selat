"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  Columns2,
  DoorOpen,
  Flag,
  Lock,
  LogIn,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { ReportConditionDialog } from "@/components/report-dialog";
import {
  OccupancyBar,
  SegmentedOccupancyMeter,
  StatusBadge,
} from "@/components/status-badge";
import { useSelat } from "@/context/selat-context";
import { fetchRoomAccessGate } from "@/lib/api";
import {
  formatRoomFreshness,
  formatScheduleBreakdown,
  formatWibTime,
} from "@/lib/status-engine";
import { doesEmailMatchCampusDomain, type RoomAccessGate } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function RoomDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const roomId = params?.id;

  const {
    rooms,
    isLoading,
    session,
    isFavorite,
    toggleFavorite,
    isInCompare,
    toggleCompare,
    openLoginGate,
    signOut,
  } = useSelat();

  const [reportOpen, setReportOpen] = useState(false);
  const [accessGate, setAccessGate] = useState<RoomAccessGate | null>(null);
  const [isCheckingGate, setIsCheckingGate] = useState(false);

  const room = rooms.find((r) => r.id === roomId);

  useEffect(() => {
    let active = true;
    if (isLoading || room || !roomId) {
      setAccessGate(null);
      setIsCheckingGate(false);
      return;
    }

    setIsCheckingGate(true);
    void fetchRoomAccessGate(roomId)
      .then((gate) => {
        if (active) setAccessGate(gate);
      })
      .finally(() => {
        if (active) setIsCheckingGate(false);
      });

    return () => {
      active = false;
    };
  }, [isLoading, room, roomId]);

  if (isLoading || isCheckingGate) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 pt-6 sm:px-6">
        <div className="h-5 w-44 animate-pulse rounded-lg bg-[#E4F0FA]" />
        <div className="mt-5 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="selat-card h-[440px] animate-pulse rounded-3xl p-6" />
          <div className="selat-card h-[440px] animate-pulse rounded-3xl p-6" />
        </div>
      </div>
    );
  }

  if (!room) {
    if (accessGate?.exists_in_db && accessGate.require_campus_login) {
      const nextUrl = encodeURIComponent(`/ruang/${roomId}`);
      const campusParam = encodeURIComponent(accessGate.campus_slug);
      const isWrongCampus =
        session.mode === "student" &&
        !doesEmailMatchCampusDomain(session.email, accessGate.email_domain);

      return (
        <div className="mx-auto max-w-xl px-4 pt-12 text-center sm:px-6">
          <div className="selat-card flex flex-col items-center rounded-3xl p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF3FD] text-[#0A699E]">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-xl font-extrabold text-selat-navy">
              Ruang {accessGate.faculty_name} khusus sivitas kampus
            </h1>
            <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
              Pengelola {accessGate.faculty_short_name} ({accessGate.campus_name}
              ) membatasi akses ruang ini hanya untuk akun terverifikasi{" "}
              <span className="font-mono font-bold text-selat-navy">
                @{accessGate.email_domain}
              </span>
              .
            </p>

            {isWrongCampus ? (
              <div className="mt-5 space-y-3">
                <p className="rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-3.5 py-2 text-xs font-semibold text-[#7A4E00]">
                  Anda saat ini masuk dengan{" "}
                  <span className="font-mono">{session.email}</span>.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    router.push(
                      `/masuk?tab=masuk&campus=${campusParam}&next=${nextUrl}`
                    );
                  }}
                  className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Ganti ke akun @{accessGate.email_domain}</span>
                </button>
              </div>
            ) : (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  href={`/masuk?tab=masuk&campus=${campusParam}&next=${nextUrl}`}
                  className="selat-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Masuk @{accessGate.email_domain}</span>
                </Link>
                <Link
                  href={`/masuk?tab=daftar&campus=${campusParam}&next=${nextUrl}`}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                >
                  Daftar akun kampus
                </Link>
              </div>
            )}

            <Link
              href={`/kampus/${accessGate.campus_slug}`}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-selat-link hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kembali ke halaman {accessGate.campus_name}</span>
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-lg px-4 pt-12 text-center sm:px-6">
        <div className="selat-card flex flex-col items-center rounded-3xl p-8">
          <Image
            src="/brand/sely-kedip.svg"
            alt="Maskot Sely"
            width={110}
            height={119}
          />
          <h1 className="mt-3 text-xl font-extrabold text-selat-navy">
            Ruang belajar tidak ditemukan
          </h1>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">
            Tautan ruang mungkin sudah berubah atau dihapus oleh pengelola
            fakultas.
          </p>
          <Link
            href="/"
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>
      </div>
    );
  }

  const savedFav = isFavorite(room.id);
  const inCompare = isInCompare(room.id);
  const isClosed = room.status === "Tutup";
  const isStale = room.status === "Tidak Ada Data Terkini";
  const scheduleRows = formatScheduleBreakdown(room.opening_hours);

  function handleOpenReport() {
    if (session.mode !== "student") {
      openLoginGate(
        "Masuk dengan email kampus untuk melaporkan kondisi ruang ke admin fakultas."
      );
      return;
    }
    setReportOpen(true);
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-5 sm:px-6 sm:pt-7">
      {/* Breadcrumb Back Navigation */}
      <Link
        href={`/kampus/${room.campus_slug || "ui"}`}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2 text-sm font-semibold text-selat-link transition-colors hover:bg-[#EBF6FD] hover:text-selat-action-hover"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        <span>Kembali ke daftar ruang {room.campus_name}</span>
      </Link>

      <div className="mt-3 grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Left Column: Live Occupancy Card + Honest Forecasting Card */}
        <div className="space-y-5">
          <section
            aria-labelledby="detail-room-title"
            className="selat-card rounded-3xl p-5 sm:p-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-lg bg-[#EBF6FD] px-2.5 py-1 text-xs font-bold text-[#0A699E]">
                  {room.faculty_name}
                </span>
                <h1
                  id="detail-room-title"
                  className="mt-2 text-2xl font-extrabold tracking-tight text-selat-navy sm:text-[28px]"
                >
                  {room.name}
                </h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-selat-muted">
                  <MapPin className="h-4 w-4 shrink-0 text-selat-subtle" aria-hidden />
                  <span>{room.building_location}</span>
                </p>
              </div>

              <StatusBadge status={room.status} />
            </div>

            {/* Big Occupancy Reading */}
            <div className="mt-6 rounded-2xl border border-[#DCEEFB] bg-[#F7FBFE] p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  {isClosed ? (
                    <p className="text-2xl font-extrabold text-selat-muted sm:text-3xl">
                      Sedang tutup
                    </p>
                  ) : isStale || room.occupancy_count === null ? (
                    <p className="text-2xl font-extrabold text-selat-muted sm:text-3xl">
                      --{" "}
                      <span className="text-base font-semibold text-selat-subtle">
                        dari {room.capacity} kapasitas
                      </span>
                    </p>
                  ) : (
                    <p className="text-3xl font-extrabold tracking-tight text-selat-navy sm:text-4xl">
                      {room.occupancy_count} orang{" "}
                      <span className="text-base font-semibold text-selat-muted sm:text-lg">
                        dari {room.capacity}
                      </span>
                    </p>
                  )}
                </div>

                <span className="text-xs font-semibold text-selat-subtle">
                  {formatRoomFreshness(room)}
                </span>
              </div>

              <OccupancyBar
                status={room.status}
                occupancyPct={room.occupancy_pct}
                className="mt-3.5 h-2.5"
              />

              <SegmentedOccupancyMeter
                status={room.status}
                className="mt-2"
              />

              {/* 3 Stat Tiles matching DT-03 */}
              <dl className="mt-4 grid grid-cols-3 gap-2.5 border-t border-[#E1F0FC] pt-4">
                <div>
                  <dt className="text-xs font-medium text-selat-subtle">
                    Terisi
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-selat-navy sm:text-base">
                    {room.occupancy_pct !== null
                      ? `${room.occupancy_pct}%`
                      : "--"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-selat-subtle">
                    Diperbarui
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-selat-navy sm:text-base">
                    {formatWibTime(room.last_captured_at)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-selat-subtle">
                    Sumber
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-selat-navy sm:text-base">
                    Edge Agent
                  </dd>
                </div>
              </dl>
            </div>

            {/* Primary Actions: Favorite & Compare */}
            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void toggleFavorite(room)}
                aria-pressed={savedFav}
                className={cn(
                  "inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors",
                  savedFav
                    ? "border-[#0C7BB8] bg-[#DDF3FD] text-[#0A699E]"
                    : "border-selat-border bg-white text-selat-navy hover:bg-[#F1F8FD]"
                )}
              >
                <Bookmark
                  className={cn("h-4 w-4", savedFav && "fill-current")}
                  aria-hidden
                />
                <span>
                  {savedFav ? "Tersimpan di Favorit" : "Simpan ke Favorit"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleCompare(room.id)}
                aria-pressed={inCompare}
                className={cn(
                  "inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all",
                  inCompare
                    ? "border-[#0C7BB8] bg-[#0C7BB8] text-white"
                    : "selat-btn-primary border-transparent"
                )}
              >
                {inCompare ? (
                  <Check className="h-4 w-4" aria-hidden />
                ) : (
                  <Columns2 className="h-4 w-4" aria-hidden />
                )}
                <span>
                  {inCompare
                    ? "Sudah di Bandingkan"
                    : "Tambahkan ke Bandingkan"}
                </span>
              </button>
            </div>
          </section>

          {/* Honest Future Scope Card: Perkiraan jam sepi (Verbatim Figma DT-03) */}
          <section
            aria-label="Perkiraan jam sepi"
            className="rounded-3xl border border-dashed border-[#9BCBEB] bg-white/75 p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
                <h2 className="text-base font-extrabold text-selat-navy">
                  Perkiraan jam sepi
                </h2>
              </div>
              <span className="rounded-full border border-[#F7DC9C] bg-[#FFF4D6] px-3 py-0.5 text-xs font-bold text-[#7A4E00]">
                Pengembangan lanjutan
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
              Akan tersedia setelah data okupansi ruang ini cukup terkumpul.
              Untuk sekarang Selat hanya menampilkan kondisi terkini.
            </p>
          </section>
        </div>

        {/* Right Column: Schedule, Access Rules, Facilities, Privacy & Report */}
        <div className="selat-card space-y-6 rounded-3xl p-5 sm:p-7">
          {/* Jam Buka */}
          <div>
            <div className="flex items-center gap-2 text-sm font-extrabold text-selat-navy">
              <Clock className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
              <h2>Jam buka hari ini</h2>
            </div>
            <p className="mt-1 text-lg font-extrabold text-selat-navy">
              {room.today_hours_label || "08.00 - 20.00"}
            </p>

            <div className="mt-3 space-y-1.5 rounded-2xl bg-[#F7FBFE] p-3.5">
              {scheduleRows.map((row) => (
                <div
                  key={row.dayLabel}
                  className={cn(
                    "flex items-center justify-between rounded-lg px-2 py-1 text-xs",
                    row.isTodayGroup
                      ? "bg-[#EBF6FD] font-bold text-[#0A699E]"
                      : "font-medium text-selat-muted"
                  )}
                >
                  <span>{row.dayLabel}</span>
                  <span>{row.hoursLabel}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Siapa yang boleh masuk */}
          <div className="border-t border-[#EBF3FA] pt-5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-selat-navy">
              <Users className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
              <h2>Siapa yang boleh masuk</h2>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {room.allowed_roles.map((role) => (
                <span
                  key={role}
                  className="rounded-xl border border-[#BFE6FA] bg-[#F1F8FD] px-3 py-1 text-xs font-bold text-selat-navy"
                >
                  {role}
                </span>
              ))}
            </div>
          </div>

          {/* Cara masuk */}
          <div className="border-t border-[#EBF3FA] pt-5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-selat-navy">
              <DoorOpen className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
              <h2>Cara masuk</h2>
            </div>
            <p className="mt-1.5 text-sm font-bold text-selat-navy">
              {room.access_method}
            </p>
            {room.access_note && (
              <p className="mt-1 text-xs font-medium text-selat-muted">
                {room.access_note}
              </p>
            )}
          </div>

          {/* Fasilitas */}
          <div className="border-t border-[#EBF3FA] pt-5">
            <h2 className="text-sm font-extrabold text-selat-navy">
              Fasilitas ruang
            </h2>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {room.facilities.length > 0 ? (
                room.facilities.map((fac) => (
                  <span
                    key={fac}
                    className="rounded-xl bg-[#F1F8FD] px-3 py-1.5 text-xs font-semibold text-selat-navy"
                  >
                    {fac}
                  </span>
                ))
              ) : (
                <span className="text-xs font-medium text-selat-muted">
                  Belum ada daftar fasilitas tercatat.
                </span>
              )}
            </div>
          </div>

          {/* Privacy Guarantee + Report Action */}
          <div className="border-t border-[#EBF3FA] pt-5">
            <div className="flex items-start gap-2.5 rounded-2xl bg-[#F1F8FD] p-3.5 text-xs font-medium text-selat-muted">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-[#146343]"
                aria-hidden
              />
              <p>
                Kamera hanya menghitung orang di perangkat lokal kampus. Gambar
                langsung dihapus dan tidak pernah dikirim ke server.
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs font-medium text-selat-subtle">
                Kondisi di lapangan berbeda?
              </span>
              <button
                type="button"
                onClick={handleOpenReport}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-selat-link underline underline-offset-4 transition-colors hover:bg-[#EBF6FD] hover:text-selat-action-hover"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden />
                <span>Laporkan kondisi ruang</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <ReportConditionDialog
        room={room}
        open={reportOpen}
        onOpenChange={setReportOpen}
      />
    </div>
  );
}
