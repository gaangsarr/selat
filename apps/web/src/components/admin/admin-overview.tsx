"use client";

import React, { useMemo } from "react";
import Image from "next/image";
import {
  ArrowRight,
  CheckCircle2,
  FileEdit,
  Flag,
  Globe,
  ImageIcon,
  ImageOff,
  KeyRound,
  Lock,
  MinusCircle,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  WifiOff,
} from "lucide-react";
import { ConnectionBadge } from "@/components/admin/connection-badge";
import { PublicationBadge } from "@/components/admin/publication-badge";
import { OccupancyBar, StatusBadge } from "@/components/status-badge";
import { formatWibTime } from "@/lib/status-engine";
import type { Language } from "@/lib/i18n/config";
import { LOCALE_TAG } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-context";
import {
  formatRoomFreshnessLabel,
  reportCategoryLabel,
} from "@/lib/i18n/labels";
import type {
  AdminEditablePublicationStatus,
  AdminOperatorSession,
  Room,
  RoomReport,
} from "@/lib/types";

export type AdminTabKey =
  | "overview"
  | "keys"
  | "edge-agent"
  | "add-room"
  | "reports"
  | "privacy";

function getWibGreeting(language: Language): {
  greeting: string;
  dateLabel: string;
} {
  const now = new Date();
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr) % 24;

  const en = language === "en";
  let greeting = en ? "Good evening" : "Selamat malam";
  if (hour >= 4 && hour < 11) greeting = en ? "Good morning" : "Selamat pagi";
  else if (hour >= 11 && hour < 15)
    greeting = en ? "Good afternoon" : "Selamat siang";
  else if (hour >= 15 && hour < 18)
    greeting = en ? "Good afternoon" : "Selamat sore";

  const dateLabel = new Intl.DateTimeFormat(LOCALE_TAG[language], {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);

  return { greeting, dateLabel };
}

export function AdminOverviewPanel({
  admin,
  rooms,
  reports,
  onNavigateTab,
  onToggleTempClose,
  onChangePublicationStatus,
  onEditRoom,
  onRequestDeleteRoom,
}: {
  admin: AdminOperatorSession;
  rooms: Room[];
  reports: RoomReport[];
  onNavigateTab: (tab: AdminTabKey) => void;
  onToggleTempClose: (room: Room) => void;
  onChangePublicationStatus: (
    room: Room,
    nextStatus: AdminEditablePublicationStatus
  ) => void;
  onEditRoom: (room: Room) => void;
  onRequestDeleteRoom: (room: Room) => void;
}) {
  const { language, tr } = useLanguage();
  const { greeting, dateLabel } = useMemo(
    () => getWibGreeting(language),
    [language]
  );
  const freshness = (rm: Room) => formatRoomFreshnessLabel(rm, language);
  const peopleWord = (n: number) => tr("orang", n === 1 ? "person" : "people");

  const stats = useMemo(() => {
    const total = rooms.length;
    const connected = rooms.filter(
      (r) =>
        r.connection_status === "terhubung" ||
        r.connection_status === "tidur_terjadwal"
    ).length;
    const attentionConn = rooms.filter(
      (r) =>
        r.connection_status === "terputus" ||
        r.connection_status === "belum_terhubung"
    ).length;
    const closed = rooms.filter((r) => r.status === "Tutup").length;

    let latestIso: string | null = null;
    for (const r of rooms) {
      if (
        r.last_captured_at &&
        (!latestIso || r.last_captured_at > latestIso)
      ) {
        latestIso = r.last_captured_at;
      }
    }

    return {
      total,
      connected,
      attentionConn,
      closed,
      latestTimeLabel: latestIso
        ? formatWibTime(latestIso)
        : tr("Belum ada data", "No data yet"),
    };
  }, [rooms, tr]);

  const problemRooms = useMemo(
    () =>
      rooms.filter(
        (r) =>
          r.connection_status === "terputus" ||
          r.connection_status === "belum_terhubung"
      ),
    [rooms]
  );

  const openReports = useMemo(
    () => reports.filter((rep) => rep.status !== "selesai"),
    [reports]
  );

  return (
    <div className="space-y-6">
      {/* Greeting Banner matching Figma A-01 (#414:3059) */}
      <section
        aria-label={tr("Ringkasan operator fakultas", "Faculty operator summary")}
        className="flex flex-col justify-between gap-4 rounded-3xl border border-[#BFE6FA] bg-[#DDF3FD] px-6 py-6 sm:flex-row sm:items-center sm:px-8"
      >
        <div>
          <p className="text-xs font-bold text-selat-muted">
            {admin.faculty.name} · {dateLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            {greeting}, {tr("Operator", "Operator")}
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed font-normal text-selat-muted">
            {tr(
              `${stats.total} ruang dikelola · data terakhir masuk`,
              `${stats.total} ${stats.total === 1 ? "room" : "rooms"} managed · last data received`
            )}{" "}
            <strong className="font-bold text-selat-navy">
              {stats.latestTimeLabel}
            </strong>
          </p>
        </div>

        <Image
          src="/brand/sely-senyum.svg"
          alt={tr("Maskot Sely di panel operator", "Sely the mascot on the operator panel")}
          width={106}
          height={116}
          className="hidden shrink-0 sm:block"
        />
      </section>

      {/* 4 Stat Tiles matching Figma A-01 (#406:3309) */}
      <section
        aria-label={tr("Statistik kesehatan ruang", "Room health stats")}
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
      >
        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-selat-navy">
            {stats.total}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            {tr("ruang terdaftar", "rooms registered")}
          </p>
        </div>

        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-[#146343]">
            {stats.connected}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            {tr("agen terhubung", "agents connected")}
          </p>
        </div>

        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-[#B4232E]">
            {stats.attentionConn}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            {tr("agen terputus / belum terhubung", "agents offline / not connected")}
          </p>
        </div>

        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-selat-muted">
            {stats.closed}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            {tr("ruang sedang tutup", "rooms currently closed")}
          </p>
        </div>
      </section>

      {/* Perlu Tindakan & Akses Cepat matching Figma A-01 (#414:3104) */}
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <section
          aria-labelledby="heading-perlu-tindakan"
          className="selat-card overflow-hidden rounded-[20px]"
        >
          <div className="flex items-center justify-between border-b border-[#EBF3FA] px-5 py-4">
            <h2
              id="heading-perlu-tindakan"
              className="text-base font-bold text-selat-navy"
            >
              {tr("Perlu tindakan", "Needs attention")}
            </h2>
            <span className="rounded-full bg-[#F1F8FD] px-2.5 py-0.5 text-xs font-bold text-selat-muted">
              {problemRooms.length + (openReports.length > 0 ? 1 : 0)}{" "}
              {tr(
                "item",
                problemRooms.length + (openReports.length > 0 ? 1 : 0) === 1
                  ? "item"
                  : "items"
              )}
            </span>
          </div>

          <div className="divide-y divide-[#DDE7F0]">
            {problemRooms.length === 0 && openReports.length === 0 ? (
              <div className="flex items-center gap-3 px-5 py-6 text-sm font-semibold text-[#146343]">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
                <span>
                  {tr(
                    "Seluruh kamera Edge Agent terhubung dan tidak ada laporan mahasiswa yang menunggu tindak lanjut.",
                    "All Edge Agent cameras are connected and there are no student reports waiting for follow-up."
                  )}
                </span>
              </div>
            ) : (
              <>
                {problemRooms.map((rm) => (
                  <div
                    key={rm.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="flex items-start gap-3">
                      {rm.connection_status === "terputus" ? (
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDECEC] text-[#B4232E]">
                          <WifiOff className="h-4 w-4" aria-hidden />
                        </div>
                      ) : (
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF4D6] text-[#7A4E00]">
                          <MinusCircle className="h-4 w-4" aria-hidden />
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-bold text-selat-navy">
                          {rm.name}
                        </p>
                        <p className="text-xs font-medium text-selat-muted">
                          {rm.connection_status === "belum_terhubung"
                            ? tr(
                                "Belum pernah dihubungkan ke Edge Agent CCTV.",
                                "Never connected to a CCTV Edge Agent."
                              )
                            : tr(
                                `Kiriman data berhenti (${freshness(rm)}). Periksa aplikasi Edge Agent di PC ruang.`,
                                `Data stopped coming in (${freshness(rm)}). Check the Edge Agent app on the room's PC.`
                              )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigateTab("keys")}
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl bg-[#EBF6FD] px-3.5 py-2 text-xs font-bold text-[#0A699E] hover:bg-[#DDF0FC]"
                    >
                      <span>{tr("Cek kunci & koneksi", "Check key & connection")}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                ))}

                {openReports.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDECEC] text-[#B4232E]">
                        <Flag className="h-4 w-4" aria-hidden />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-selat-navy">
                          {tr(
                            `${openReports.length} laporan kondisi dari mahasiswa`,
                            `${openReports.length} room ${openReports.length === 1 ? "report" : "reports"} from students`
                          )}
                        </p>
                        <p className="text-xs font-medium text-selat-muted">
                          {tr("Terbaru:", "Latest:")} {openReports[0].room_name} (
                          {reportCategoryLabel(openReports[0].category, language)})
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigateTab("reports")}
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl bg-[#EBF6FD] px-3.5 py-2 text-xs font-bold text-[#0A699E] hover:bg-[#DDF0FC]"
                    >
                      <span>{tr("Tinjau laporan", "Review reports")}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Akses Cepat Card */}
        <section
          aria-labelledby="heading-akses-cepat"
          className="selat-card rounded-[20px]"
        >
          <div className="border-b border-[#EBF3FA] px-5 py-4">
            <h2
              id="heading-akses-cepat"
              className="text-base font-bold text-selat-navy"
            >
              {tr("Akses cepat", "Quick actions")}
            </h2>
          </div>
          <div className="space-y-2.5 p-5">
            <button
              type="button"
              onClick={() => onNavigateTab("add-room")}
              className="selat-btn-primary flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              <span className="flex items-center gap-2">
                <Plus className="h-4 w-4" aria-hidden />
                <span>{tr("Tambah ruang belajar", "Add a study space")}</span>
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("keys")}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border border-selat-border bg-[#F7FBFE] px-4 py-2.5 text-sm font-semibold text-selat-navy hover:bg-[#EBF6FD]"
            >
              <span className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
                <span>{tr("Kunci API fakultas", "Faculty API keys")}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-selat-muted" aria-hidden />
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("reports")}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border border-selat-border bg-[#F7FBFE] px-4 py-2.5 text-sm font-semibold text-selat-navy hover:bg-[#EBF6FD]"
            >
              <span className="flex items-center gap-2">
                <Flag className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
                <span>{tr("Laporan mahasiswa", "Student reports")}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-selat-muted" aria-hidden />
            </button>
          </div>
        </section>
      </div>

      {/* Semua Ruang Table matching Figma A-01 (#406:3325) */}
      <section aria-labelledby="heading-semua-ruang">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="heading-semua-ruang"
            className="text-base font-bold text-selat-navy"
          >
            {tr(
              `Semua ruang ${admin.faculty.short_name}`,
              `All ${admin.faculty.short_name} rooms`
            )}
          </h2>
          <span className="text-xs font-medium text-selat-muted">
            {tr("Terakhir diperbarui", "Last updated")} {stats.latestTimeLabel}
          </span>
        </div>

        {/* Desktop Table (>= 768px) */}
        <div className="selat-card hidden overflow-hidden rounded-2xl md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#DDE7F0] bg-[#F7FBFE] text-sm font-bold text-selat-muted">
                  <th className="py-3.5 pr-4 pl-7">{tr("Ruang & lokasi", "Room & location")}</th>
                  <th className="px-4 py-3.5">{tr("Status portal", "Portal status")}</th>
                  <th className="px-4 py-3.5">{tr("Okupansi", "Occupancy")}</th>
                  <th className="px-4 py-3.5">{tr("Koneksi Edge Agent", "Edge Agent connection")}</th>
                  <th className="px-4 py-3.5">{tr("Pembaruan", "Last update")}</th>
                  <th className="py-3.5 pr-7 pl-4 text-right">{tr("Aksi", "Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE7F0] text-sm">
                {rooms.map((rm) => (
                  <tr key={rm.id} className="align-middle transition-colors hover:bg-[#F7FBFE]">
                    <td className="min-w-[240px] py-4 pr-4 pl-7">
                      <div className="flex items-center gap-3">
                        {rm.photo_urls.length > 0 ? (
                          <img
                            src={rm.photo_urls[0]}
                            alt={tr(`Foto ${rm.name}`, `${rm.name} photo`)}
                            width={44}
                            height={44}
                            decoding="async"
                            className="h-11 w-11 shrink-0 rounded-xl border border-selat-border object-cover"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F4F7FA] text-[#64748B]"
                          >
                            <ImageOff className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="leading-snug font-semibold text-selat-navy">{rm.name}</p>
                            <span
                              className={
                                rm.photo_urls.length > 0
                                  ? "inline-flex items-center gap-1 rounded-full bg-[#EBF6FD] px-2 py-0.5 text-[11px] leading-none font-semibold text-[#0A699E]"
                                  : "inline-flex items-center rounded-full bg-[#EDF1F5] px-2 py-0.5 text-[10px] leading-none font-bold tracking-wide text-[#475569]"
                              }
                            >
                              {rm.photo_urls.length > 0 && (
                                <ImageIcon className="h-3 w-3 shrink-0" aria-hidden />
                              )}
                              <span>
                                {rm.photo_urls.length > 0
                                  ? tr(
                                      `${rm.photo_urls.length}/3 foto`,
                                      `${rm.photo_urls.length}/3 photos`
                                    )
                                  : "NO PICTURE"}
                              </span>
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs font-medium text-selat-muted">
                            {rm.building_location}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col items-start gap-1.5">
                        <PublicationBadge status={rm.publication_status} size="sm" />
                        <StatusBadge status={rm.status} size="sm" className="whitespace-nowrap" />
                      </div>
                    </td>
                    <td className="w-[150px] px-4 py-4">
                      {rm.occupancy_count !== null ? (
                        <div>
                          <p className="whitespace-nowrap text-selat-navy">
                            <span className="font-bold">{rm.occupancy_count}</span>
                            <span className="font-medium text-selat-muted"> / {rm.capacity}</span>
                            <span className="ml-1.5 text-xs font-semibold text-selat-muted">
                              {rm.occupancy_pct}%
                            </span>
                          </p>
                          <OccupancyBar
                            status={rm.status}
                            occupancyPct={rm.occupancy_pct}
                            className="mt-1.5 h-1.5 w-[110px]"
                          />
                        </div>
                      ) : rm.connection_status === "terhubung" &&
                        typeof rm.last_occupancy_count === "number" ? (
                        <div>
                          <p className="whitespace-nowrap text-selat-navy">
                            <span className="font-bold">{rm.last_occupancy_count}</span>
                            <span className="font-medium text-selat-muted"> / {rm.capacity}</span>
                          </p>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#0A699E]">
                            {tr("Sensor live (di luar jam buka)", "Live sensor (outside opening hours)")}
                          </p>
                        </div>
                      ) : (
                        <p className="whitespace-nowrap font-medium text-selat-muted">
                          — / {rm.capacity}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <ConnectionBadge
                        status={rm.connection_status}
                        label={rm.connection_label}
                      />
                      {rm.agent_instance_id && (
                        <p className="mt-1 pl-1 font-mono text-[11px] text-selat-muted">
                          {rm.agent_instance_id}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-selat-muted">
                      {rm.status === "Tutup" &&
                      rm.connection_status === "terhubung" &&
                      rm.last_captured_at ? (
                        <div>
                          <span className="font-semibold text-selat-navy">
                            {formatWibTime(rm.last_captured_at)}
                          </span>
                          <p className="text-[11px] text-selat-muted">
                            Portal: {freshness(rm)}
                          </p>
                        </div>
                      ) : (
                        freshness(rm)
                      )}
                    </td>
                    <td className="py-4 pr-7 pl-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {rm.publication_status === "published" ? (
                          <button
                            type="button"
                            onClick={() => onChangePublicationStatus(rm, "draft")}
                            title={tr(
                              "Kembalikan ruang ke Draft (sembunyikan dari mahasiswa)",
                              "Revert room to Draft (hide from students)"
                            )}
                            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-[#CBD5E1] bg-[#F7FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#3D4A6A] hover:bg-[#EDF1F5]"
                          >
                            <FileEdit className="h-3.5 w-3.5" aria-hidden />
                            <span>{tr("Draft", "Draft")}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onChangePublicationStatus(rm, "published")}
                            title={tr(
                              "Publikasikan ruang agar tampil di Portal Mahasiswa",
                              "Publish room to the Student Portal"
                            )}
                            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-[#A7DFC6] bg-[#E3F6EE] px-2.5 py-1.5 text-xs font-bold text-[#146343] hover:bg-[#D1F0E2]"
                          >
                            <Globe className="h-3.5 w-3.5" aria-hidden />
                            <span>Publish</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onToggleTempClose(rm)}
                          title={
                            rm.is_temporarily_closed
                              ? tr("Buka kembali ruang", "Reopen this room")
                              : tr("Tutup sementara ruang", "Temporarily close this room")
                          }
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-selat-border bg-white px-2.5 py-1.5 text-xs font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                        >
                          {rm.is_temporarily_closed ? (
                            <>
                              <Unlock
                                className="h-3.5 w-3.5 text-[#146343]"
                                aria-hidden
                              />
                              <span>{tr("Buka ruang", "Reopen room")}</span>
                            </>
                          ) : (
                            <>
                              <Lock
                                className="h-3.5 w-3.5 text-[#7A4E00]"
                                aria-hidden
                              />
                              <span>{tr("Tutup sementara", "Close temporarily")}</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditRoom(rm)}
                          aria-label={tr(`Edit ${rm.name}`, `Edit ${rm.name}`)}
                          title={tr("Edit atribut & jadwal ruang", "Edit room details & schedule")}
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy hover:bg-[#EBF6FD]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRequestDeleteRoom(rm)}
                          aria-label={tr(`Hapus ${rm.name}`, `Delete ${rm.name}`)}
                          title={tr("Hapus ruang", "Delete room")}
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-transparent text-selat-muted hover:bg-[#FDECEC] hover:text-[#B4232E]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Dedicated Mobile Room Cards (< 768px) */}
        <div className="space-y-3 md:hidden">
          {rooms.map((rm) => (
            <article key={rm.id} className="selat-card rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  {rm.photo_urls.length > 0 ? (
                    <img
                      src={rm.photo_urls[0]}
                      alt={tr(`Foto ${rm.name}`, `${rm.name} photo`)}
                      width={44}
                      height={44}
                      decoding="async"
                      className="h-11 w-11 shrink-0 rounded-xl border border-selat-border object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F4F7FA] text-[#64748B]"
                    >
                      <ImageOff className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-selat-navy">
                        {rm.name}
                      </p>
                      <span
                        className={
                          rm.photo_urls.length > 0
                            ? "inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EBF6FD] px-2 py-0.5 text-[11px] leading-none font-semibold text-[#0A699E]"
                            : "inline-flex shrink-0 items-center rounded-full bg-[#EDF1F5] px-2 py-0.5 text-[10px] leading-none font-bold tracking-wide text-[#475569]"
                        }
                      >
                        {rm.photo_urls.length > 0 && (
                          <ImageIcon className="h-3 w-3 shrink-0" aria-hidden />
                        )}
                        <span>
                          {rm.photo_urls.length > 0
                            ? tr(
                                `${rm.photo_urls.length}/3 foto`,
                                `${rm.photo_urls.length}/3 photos`
                              )
                            : "NO PICTURE"}
                        </span>
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-medium text-selat-muted">
                      {rm.building_location}
                    </p>
                  </div>
                </div>
                <StatusBadge status={rm.status} size="sm" />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-selat-navy">
                  {rm.occupancy_count !== null
                    ? `${rm.occupancy_count} / ${rm.capacity} ${peopleWord(rm.capacity)} (${rm.occupancy_pct}%)`
                    : rm.connection_status === "terhubung" &&
                        typeof rm.last_occupancy_count === "number"
                      ? `${rm.last_occupancy_count} / ${rm.capacity} ${peopleWord(rm.capacity)} (${tr("sensor live", "live sensor")})`
                      : `-- / ${rm.capacity} ${peopleWord(rm.capacity)}`}
                </span>
                <span className="font-medium text-selat-muted">
                  {rm.status === "Tutup" &&
                  rm.connection_status === "terhubung" &&
                  rm.last_captured_at
                    ? `${formatWibTime(rm.last_captured_at)} · ${freshness(rm)}`
                    : freshness(rm)}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <PublicationBadge status={rm.publication_status} size="sm" />
                <ConnectionBadge
                  status={rm.connection_status}
                  label={rm.connection_label}
                  agentId={rm.agent_instance_id}
                />
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#EBF3FA] pt-3">
                {rm.publication_status === "published" ? (
                  <button
                    type="button"
                    onClick={() => onChangePublicationStatus(rm, "draft")}
                    className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#F7FAFC] px-3 py-1.5 text-xs font-semibold text-[#3D4A6A] hover:bg-[#EDF1F5]"
                  >
                    <FileEdit className="h-3.5 w-3.5" aria-hidden />
                    <span>{tr("Jadikan Draft", "Set Draft")}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onChangePublicationStatus(rm, "published")}
                    className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#A7DFC6] bg-[#E3F6EE] px-3 py-1.5 text-xs font-bold text-[#146343] hover:bg-[#D1F0E2]"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden />
                    <span>Publish</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleTempClose(rm)}
                  className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-selat-border bg-white px-3 py-1.5 text-xs font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                >
                  {rm.is_temporarily_closed ? (
                    <>
                      <Unlock
                        className="h-3.5 w-3.5 text-[#146343]"
                        aria-hidden
                      />
                      <span>{tr("Buka ruang", "Reopen room")}</span>
                    </>
                  ) : (
                    <>
                      <Lock
                        className="h-3.5 w-3.5 text-[#7A4E00]"
                        aria-hidden
                      />
                      <span>{tr("Tutup sementara", "Close temporarily")}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onEditRoom(rm)}
                  aria-label={tr(`Edit ${rm.name}`, `Edit ${rm.name}`)}
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy hover:bg-[#EBF6FD]"
                >
                  <Pencil className="h-4 w-4" aria-hidden />
                </button>

                <button
                  type="button"
                  onClick={() => onRequestDeleteRoom(rm)}
                  aria-label={tr(`Hapus ${rm.name}`, `Delete ${rm.name}`)}
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-[#FDECEC] hover:text-[#B4232E]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
