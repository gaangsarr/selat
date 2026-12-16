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
  Sparkles,
  Users,
  Wifi,
} from "lucide-react";
import { ReportConditionDialog } from "@/components/report-dialog";
import {
  OccupancyBar,
  SegmentedOccupancyMeter,
  StatusBadge,
} from "@/components/status-badge";
import { useSelat } from "@/context/selat-context";
import { fetchRoomAccessGate } from "@/lib/api";
import { formatScheduleBreakdown, formatWibTime } from "@/lib/status-engine";
import { useLanguage } from "@/lib/i18n/language-context";
import {
  dayGroupLabel,
  facilityLabel,
  formatRoomFreshnessLabel,
  peopleCount,
  roleLabel,
  translateEngineLabel,
} from "@/lib/i18n/labels";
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
    canFavoriteRoom,
    isInCompare,
    toggleCompare,
    canCompareRoom,
    openLoginGate,
    signOut,
  } = useSelat();
  const { language, tr } = useLanguage();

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
      <div className="mx-auto max-w-[1320px] px-4 pt-3 sm:px-6">
        <div className="h-5 w-44 animate-pulse rounded-lg bg-[#E4F0FA]" />
        <div className="mt-3 grid gap-4 lg:grid-cols-12">
          <div className="selat-card h-[460px] animate-pulse rounded-3xl p-6 lg:col-span-6" />
          <div className="selat-card h-[460px] animate-pulse rounded-3xl p-6 lg:col-span-6" />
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
              {tr(
                `Ruang ${accessGate.faculty_name} khusus sivitas kampus`,
                `${accessGate.faculty_name} rooms are for campus members only`
              )}
            </h1>
            <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
              {tr(
                `Pengelola ${accessGate.faculty_short_name} (${accessGate.campus_name}) membatasi akses ruang ini hanya untuk akun terverifikasi`,
                `${accessGate.faculty_short_name} (${accessGate.campus_name}) limits this room to verified accounts from`
              )}{" "}
              <span className="font-mono font-bold text-selat-navy">
                @{accessGate.email_domain}
              </span>
              .
            </p>

            {isWrongCampus ? (
              <div className="mt-5 space-y-3">
                <p className="rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-3.5 py-2 text-xs font-semibold text-[#7A4E00]">
                  {tr("Anda saat ini masuk dengan", "You're currently signed in as")}{" "}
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
                  <span>
                    {tr(
                      `Ganti ke akun @${accessGate.email_domain}`,
                      `Switch to an @${accessGate.email_domain} account`
                    )}
                  </span>
                </button>
              </div>
            ) : (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  href={`/masuk?tab=masuk&campus=${campusParam}&next=${nextUrl}`}
                  className="selat-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {tr(
                      `Masuk @${accessGate.email_domain}`,
                      `Sign in with @${accessGate.email_domain}`
                    )}
                  </span>
                </Link>
                <Link
                  href={`/masuk?tab=daftar&campus=${campusParam}&next=${nextUrl}`}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                >
                  {tr("Daftar akun kampus", "Create a campus account")}
                </Link>
              </div>
            )}

            <Link
              href={`/kampus/${accessGate.campus_slug}`}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-selat-link hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {tr(
                  `Kembali ke halaman ${accessGate.campus_name}`,
                  `Back to ${accessGate.campus_name}`
                )}
              </span>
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
            alt={tr("Maskot Sely", "Sely the mascot")}
            width={110}
            height={119}
          />
          <h1 className="mt-3 text-xl font-extrabold text-selat-navy">
            {tr("Ruang belajar tidak ditemukan", "Study space not found")}
          </h1>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">
            {tr(
              "Tautan ruang mungkin sudah berubah atau dihapus oleh pengelola fakultas.",
              "The link may have changed, or the faculty may have removed this room."
            )}
          </p>
          <Link
            href="/"
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span>{tr("Kembali ke Beranda", "Back to home")}</span>
          </Link>
        </div>
      </div>
    );
  }

  const savedFav = isFavorite(room.id);
  const inCompare = isInCompare(room.id);
  const isOtherCampusFavoriteLocked =
    session.mode === "student" && !canFavoriteRoom(room) && !savedFav;
  const isOtherCampusCompareLocked =
    session.mode === "student" && !canCompareRoom(room) && !inCompare;
  const isClosed = room.status === "Tutup";
  const isStale = room.status === "Tidak Ada Data Terkini";
  const scheduleRows = formatScheduleBreakdown(room.opening_hours);
  const otherScheduleRows = scheduleRows.filter((row) => !row.isTodayGroup);

  function handleOpenReport() {
    if (session.mode !== "student") {
      openLoginGate(
        tr(
          "Masuk dengan email kampus untuk melaporkan kondisi ruang ke admin fakultas.",
          "Sign in with your campus email to report a room issue to the faculty admin."
        )
      );
      return;
    }
    setReportOpen(true);
  }

  return (
    <div className="mx-auto max-w-[1320px] px-4 pt-2 sm:px-6 sm:pt-3">
      {/* Breadcrumb Back Navigation */}
      <Link
        href={`/kampus/${room.campus_slug || "ui"}`}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2 text-sm font-semibold text-selat-link transition-colors hover:bg-[#EBF6FD] hover:text-selat-action-hover"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        <span>
          {tr(
            `Kembali ke daftar ruang ${room.campus_name}`,
            `Back to ${room.campus_name} rooms`
          )}
        </span>
      </Link>

      <div className="mt-2.5 grid gap-4 lg:grid-cols-12 lg:items-stretch">
        {/* Left Column: Live Occupancy Card + Honest Forecasting Card */}
        <div className="flex flex-col gap-4 lg:col-span-6">
          <section
            aria-labelledby="detail-room-title"
            className="selat-card flex flex-1 flex-col justify-between rounded-3xl p-5 sm:p-6"
          >
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-block rounded-lg bg-[#EBF6FD] px-2.5 py-1 text-xs font-bold text-[#0A699E]">
                    {room.faculty_name}
                  </span>
                  <h1
                    id="detail-room-title"
                    className="mt-2 text-2xl leading-tight font-extrabold tracking-tight text-selat-navy sm:text-[26px]"
                  >
                    {room.name}
                  </h1>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-selat-muted">
                    <MapPin
                      className="h-4 w-4 shrink-0 text-selat-subtle"
                      aria-hidden
                    />
                    <span>{room.building_location}</span>
                  </p>
                </div>

                <StatusBadge status={room.status} />
              </div>

              {/* Big Occupancy Reading */}
              <div className="mt-4 rounded-2xl border border-[#DCEEFB] bg-[#F7FBFE] p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    {isClosed ? (
                      <p className="text-2xl font-extrabold text-selat-muted sm:text-[28px]">
                        {tr("Sedang tutup", "Closed right now")}
                      </p>
                    ) : isStale || room.occupancy_count === null ? (
                      <p className="text-2xl font-extrabold text-selat-muted sm:text-[28px]">
                        --{" "}
                        <span className="text-sm font-semibold text-selat-subtle sm:text-base">
                          {tr(
                            `dari ${room.capacity} kapasitas`,
                            `of ${room.capacity} capacity`
                          )}
                        </span>
                      </p>
                    ) : (
                      <p className="text-3xl font-extrabold tracking-tight text-selat-navy sm:text-[34px]">
                        {peopleCount(room.occupancy_count, language)}{" "}
                        <span className="text-base font-semibold text-selat-muted">
                          {tr(`dari ${room.capacity}`, `of ${room.capacity}`)}
                        </span>
                      </p>
                    )}
                  </div>

                  <span className="text-xs font-semibold text-selat-subtle">
                    {formatRoomFreshnessLabel(room, language)}
                  </span>
                </div>

                <OccupancyBar
                  status={room.status}
                  occupancyPct={room.occupancy_pct}
                  className="mt-3 h-2.5"
                />

                <SegmentedOccupancyMeter
                  status={room.status}
                  className="mt-2"
                />

                {/* 3 Stat Tiles */}
                <dl className="mt-3.5 grid grid-cols-3 gap-2.5 border-t border-[#E1F0FC] pt-3">
                  <div>
                    <dt className="text-xs font-medium text-selat-subtle">
                      {tr("Terisi", "Occupied")}
                    </dt>
                    <dd className="mt-0.5 text-sm font-extrabold text-selat-navy sm:text-base">
                      {room.occupancy_pct !== null
                        ? `${room.occupancy_pct}%`
                        : "--"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-selat-subtle">
                      {tr("Diperbarui", "Updated")}
                    </dt>
                    <dd className="mt-0.5 text-sm font-extrabold text-selat-navy sm:text-base">
                      {formatWibTime(room.last_captured_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-selat-subtle">
                      {tr("Sumber", "Source")}
                    </dt>
                    <dd className="mt-0.5 text-sm font-extrabold text-selat-navy sm:text-base">
                      Edge Agent
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Primary Actions: Favorite & Compare */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isOtherCampusFavoriteLocked}
                onClick={() => void toggleFavorite(room)}
                aria-pressed={savedFav}
                title={
                  isOtherCampusFavoriteLocked
                    ? tr(
                        "Kamu hanya bisa memfavoritkan ruang dari kampusmu sendiri.",
                        "You can only save rooms from your own campus."
                      )
                    : undefined
                }
                className={cn(
                  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors",
                  isOtherCampusFavoriteLocked
                    ? "cursor-not-allowed border-selat-border/70 bg-[#F7FBFE] text-selat-subtle"
                    : savedFav
                      ? "cursor-pointer border-[#0C7BB8] bg-[#DDF3FD] text-[#0A699E]"
                      : "cursor-pointer border-selat-border bg-white text-selat-navy hover:bg-[#F1F8FD]"
                )}
              >
                <Bookmark
                  className={cn("h-4 w-4", savedFav && "fill-current")}
                  aria-hidden
                />
                <span>
                  {isOtherCampusFavoriteLocked
                    ? tr("Favorit khusus kampus ini", "Saving is for this campus only")
                    : savedFav
                      ? tr("Tersimpan di Favorit", "Saved")
                      : tr("Simpan ke Favorit", "Save room")}
                </span>
              </button>

              <button
                type="button"
                disabled={isOtherCampusCompareLocked}
                onClick={() => toggleCompare(room.id)}
                aria-pressed={inCompare}
                title={
                  isOtherCampusCompareLocked
                    ? tr(
                        "Kamu hanya bisa membandingkan ruang dari kampusmu sendiri.",
                        "You can only compare rooms from your own campus."
                      )
                    : undefined
                }
                className={cn(
                  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-all",
                  isOtherCampusCompareLocked
                    ? "cursor-not-allowed border-selat-border/70 bg-[#F7FBFE] text-selat-subtle"
                    : inCompare
                      ? "cursor-pointer border-[#0C7BB8] bg-[#0C7BB8] text-white"
                      : "selat-btn-primary cursor-pointer border-transparent"
                )}
              >
                {inCompare ? (
                  <Check className="h-4 w-4" aria-hidden />
                ) : (
                  <Columns2 className="h-4 w-4" aria-hidden />
                )}
                <span>
                  {isOtherCampusCompareLocked
                    ? tr("Bandingkan khusus kampus ini", "Comparing is for this campus only")
                    : inCompare
                      ? tr("Sudah di Bandingkan", "Added to comparison")
                      : tr("Tambahkan ke Bandingkan", "Add to comparison")}
                </span>
              </button>
            </div>
          </section>

          {/* Honest Future Scope Card: Perkiraan jam sepi */}
          <section
            aria-label={tr("Perkiraan jam sepi", "Quiet-hour forecast")}
            className="rounded-3xl border border-dashed border-[#9BCBEB] bg-white/75 px-5 py-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
                <h2 className="text-sm font-extrabold text-selat-navy sm:text-base">
                  {tr("Perkiraan jam sepi", "Quiet-hour forecast")}
                </h2>
              </div>
              <span className="rounded-full border border-[#F7DC9C] bg-[#FFF4D6] px-2.5 py-0.5 text-[11px] font-bold text-[#7A4E00]">
                {tr("Fitur Premium", "Premium feature")}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed font-medium text-selat-muted sm:text-[13px]">
              {tr(
                "Akan tersedia setelah data okupansi ruang ini cukup terkumpul. Untuk sekarang SELAT hanya menampilkan kondisi terkini.",
                "Coming once we've collected enough occupancy data for this room. For now, SELAT only shows live conditions."
              )}
            </p>
          </section>
        </div>

        {/* Right Column: Schedule, Access Rules, Facilities & Report */}
        <div className="selat-card flex flex-col justify-between gap-4 rounded-3xl p-5 sm:p-6 lg:col-span-6">
          <div>
            {/* Jam Buka */}
            <div className="flex items-start gap-3.5 pb-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
                <Clock className="h-5 w-5" aria-hidden />
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-xs font-medium text-selat-subtle">
                  {tr("Jam buka hari ini", "Today's hours")}
                </h2>
                <p className="mt-0.5 text-xl font-extrabold tracking-tight text-selat-navy">
                  {translateEngineLabel(
                    room.today_hours_label || "08.00 - 20.00",
                    language
                  )}
                </p>

                <div className="mt-2.5 space-y-1.5">
                  {otherScheduleRows.map((row) => (
                    <div
                      key={row.dayLabel}
                      className="flex items-center justify-between gap-4 text-xs"
                    >
                      <span className="font-medium text-selat-muted">
                        {row.dayLabel === "Minggu"
                          ? tr("Minggu dan libur", "Sundays & holidays")
                          : dayGroupLabel(row.dayLabel, language)}
                      </span>
                      <span className="shrink-0 font-semibold text-selat-navy">
                        {translateEngineLabel(row.hoursLabel, language)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Siapa yang boleh masuk */}
            <div className="flex items-start gap-3.5 border-t border-[#DDF0FC] py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
                <Users className="h-5 w-5" aria-hidden />
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-xs font-medium text-selat-subtle">
                  {tr("Siapa yang boleh masuk", "Who can use it")}
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {room.allowed_roles.map((role) => (
                    <span
                      key={role}
                      className="rounded-full border border-[#BFE6FA] bg-white px-3 py-1 text-xs font-semibold text-selat-navy"
                    >
                      {roleLabel(role, language)}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Cara masuk */}
            <div className="flex items-start gap-3.5 border-t border-[#DDF0FC] py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
                <DoorOpen className="h-5 w-5" aria-hidden />
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-xs font-medium text-selat-subtle">
                  {tr("Cara masuk", "How to get in")}
                </h2>
                <p className="mt-1 text-sm font-bold text-selat-navy">
                  {room.access_method}
                </p>
                {room.access_note && (
                  <p className="mt-0.5 text-xs leading-relaxed font-medium text-selat-muted">
                    {room.access_note}
                  </p>
                )}
              </div>
            </div>

            {/* Fasilitas */}
            <div className="flex items-start gap-3.5 border-t border-[#DDF0FC] pt-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
                <Wifi className="h-5 w-5" aria-hidden />
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-xs font-medium text-selat-subtle">
                  {tr("Fasilitas", "Facilities")}
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {room.facilities.length > 0 ? (
                    room.facilities.map((fac) => (
                      <span
                        key={fac}
                        className="rounded-full border border-[#BFE6FA] bg-white px-3 py-1 text-xs font-semibold text-selat-navy"
                      >
                        {facilityLabel(fac, language)}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs font-medium text-selat-muted">
                      {tr(
                        "Belum ada daftar fasilitas tercatat.",
                        "No facilities listed yet."
                      )}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Report Action */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DDF0FC] pt-3">
            <span className="text-xs font-medium text-selat-subtle">
              {tr("Kondisi di lapangan berbeda?", "Not what you see on site?")}
            </span>
            <button
              type="button"
              onClick={handleOpenReport}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-selat-link underline underline-offset-4 transition-colors hover:bg-[#EBF6FD] hover:text-selat-action-hover"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("Laporkan kondisi ruang", "Report a room issue")}</span>
            </button>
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
