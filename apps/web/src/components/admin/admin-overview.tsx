"use client";

import React, { useMemo } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flag,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  WifiOff,
} from "lucide-react";
import { ConnectionBadge } from "@/components/admin/connection-badge";
import { StatusBadge } from "@/components/status-badge";
import { formatRoomFreshness, formatWibTime } from "@/lib/status-engine";
import type {
  AdminOperatorSession,
  Room,
  RoomReport,
} from "@/lib/types";

export type AdminTabKey = "overview" | "keys" | "add-room" | "reports" | "privacy";

function getWibGreeting(): { greeting: string; dateLabel: string } {
  const now = new Date();
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr) % 24;

  let greeting = "Selamat malam";
  if (hour >= 4 && hour < 11) greeting = "Selamat pagi";
  else if (hour >= 11 && hour < 15) greeting = "Selamat siang";
  else if (hour >= 15 && hour < 18) greeting = "Selamat sore";

  const dateLabel = new Intl.DateTimeFormat("id-ID", {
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
  onEditRoom,
  onRequestDeleteRoom,
}: {
  admin: AdminOperatorSession;
  rooms: Room[];
  reports: RoomReport[];
  onNavigateTab: (tab: AdminTabKey) => void;
  onToggleTempClose: (room: Room) => void;
  onEditRoom: (room: Room) => void;
  onRequestDeleteRoom: (room: Room) => void;
}) {
  const { greeting, dateLabel } = useMemo(() => getWibGreeting(), []);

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
      latestTimeLabel: latestIso ? formatWibTime(latestIso) : "Belum ada data",
    };
  }, [rooms]);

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
        aria-label="Ringkasan operator fakultas"
        className="flex flex-col justify-between gap-4 rounded-3xl border border-[#BFE6FA] bg-[#DDF3FD] px-6 py-6 sm:flex-row sm:items-center sm:px-8"
      >
        <div>
          <p className="text-xs font-bold text-selat-muted">
            {admin.faculty.name} · {dateLabel}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-selat-navy sm:text-[28px]">
            {greeting}, Operator
          </h1>
          <p className="mt-1 text-sm font-medium text-selat-muted sm:text-[15px]">
            {stats.total} ruang dikelola · data terakhir masuk{" "}
            <strong className="font-bold text-selat-navy">
              {stats.latestTimeLabel}
            </strong>
          </p>
        </div>

        <Image
          src="/brand/sely-senyum.svg"
          alt="Maskot Sely di panel operator"
          width={106}
          height={116}
          className="hidden shrink-0 sm:block"
        />
      </section>

      {/* 4 Stat Tiles matching Figma A-01 (#406:3309) */}
      <section
        aria-label="Statistik kesehatan ruang"
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
      >
        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-selat-navy">
            {stats.total}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            ruang terdaftar
          </p>
        </div>

        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-[#146343]">
            {stats.connected}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            agen terhubung
          </p>
        </div>

        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-[#B4232E]">
            {stats.attentionConn}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            agen terputus / belum terhubung
          </p>
        </div>

        <div className="selat-card rounded-2xl p-5">
          <p className="text-3xl font-extrabold text-selat-muted">
            {stats.closed}
          </p>
          <p className="mt-1 text-[13px] font-medium text-selat-muted">
            ruang sedang tutup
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
              className="text-base font-extrabold text-selat-navy"
            >
              Perlu tindakan
            </h2>
            <span className="rounded-full bg-[#F1F8FD] px-2.5 py-0.5 text-xs font-bold text-selat-muted">
              {problemRooms.length + (openReports.length > 0 ? 1 : 0)} item
            </span>
          </div>

          <div className="divide-y divide-[#EDF1F5]">
            {problemRooms.length === 0 && openReports.length === 0 ? (
              <div className="flex items-center gap-3 px-5 py-6 text-sm font-semibold text-[#146343]">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
                <span>
                  Seluruh kamera Edge Agent terhubung dan tidak ada laporan
                  mahasiswa yang menunggu tindak lanjut.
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
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF4D6] text-[#7A4E00]">
                        {rm.connection_status === "terputus" ? (
                          <WifiOff className="h-4 w-4" aria-hidden />
                        ) : (
                          <AlertTriangle className="h-4 w-4" aria-hidden />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-selat-navy">
                          {rm.name}
                        </p>
                        <p className="text-xs font-medium text-selat-muted">
                          {rm.connection_status === "belum_terhubung"
                            ? "Belum pernah dihubungkan ke Edge Agent CCTV."
                            : `Kiriman data berhenti (${formatRoomFreshness(rm)}). Periksa aplikasi Edge Agent di PC ruang.`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigateTab("keys")}
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl bg-[#EBF6FD] px-3.5 py-2 text-xs font-bold text-[#0A699E] hover:bg-[#DDF0FC]"
                    >
                      <span>Cek kunci & koneksi</span>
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
                          {openReports.length} laporan kondisi dari mahasiswa
                        </p>
                        <p className="text-xs font-medium text-selat-muted">
                          Terbaru: {openReports[0].room_name} (
                          {openReports[0].category})
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigateTab("reports")}
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl bg-[#EBF6FD] px-3.5 py-2 text-xs font-bold text-[#0A699E] hover:bg-[#DDF0FC]"
                    >
                      <span>Tinjau laporan</span>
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
              className="text-base font-extrabold text-selat-navy"
            >
              Akses cepat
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
                <span>Tambah ruang belajar</span>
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
                <span>Kunci API fakultas</span>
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
                <span>Laporan mahasiswa</span>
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
            className="text-lg font-bold text-selat-navy"
          >
            Semua ruang {admin.faculty.short_name}
          </h2>
          <span className="text-xs font-medium text-selat-muted">
            Terakhir diperbarui {stats.latestTimeLabel}
          </span>
        </div>

        {/* Desktop Table (>= 768px) */}
        <div className="selat-card hidden overflow-hidden rounded-2xl md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EBF3FA] bg-[#F7FBFE] text-xs font-bold text-selat-muted">
                  <th className="px-5 py-3.5">Ruang & lokasi</th>
                  <th className="px-4 py-3.5">Status portal</th>
                  <th className="px-4 py-3.5">Okupansi</th>
                  <th className="px-4 py-3.5">Koneksi Edge Agent</th>
                  <th className="px-4 py-3.5">Pembaruan</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-sm">
                {rooms.map((rm) => (
                  <tr key={rm.id} className="hover:bg-[#F9FCFF]">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-selat-navy">{rm.name}</p>
                      <p className="text-xs font-medium text-selat-muted">
                        {rm.building_location}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={rm.status} size="sm" />
                    </td>
                    <td className="px-4 py-3.5 font-bold text-selat-navy">
                      {rm.occupancy_count !== null ? (
                        `${rm.occupancy_count} / ${rm.capacity} (${rm.occupancy_pct}%)`
                      ) : rm.connection_status === "terhubung" &&
                        typeof rm.last_occupancy_count === "number" ? (
                        <div>
                          <span>
                            {rm.last_occupancy_count} / {rm.capacity}
                          </span>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#0A699E]">
                            Sensor live (di luar jam buka)
                          </p>
                        </div>
                      ) : (
                        `-- / ${rm.capacity}`
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <ConnectionBadge
                        status={rm.connection_status}
                        label={rm.connection_label}
                        agentId={rm.agent_instance_id}
                      />
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-selat-muted">
                      {rm.status === "Tutup" &&
                      rm.connection_status === "terhubung" &&
                      rm.last_captured_at ? (
                        <div>
                          <span className="font-semibold text-selat-navy">
                            {formatWibTime(rm.last_captured_at)}
                          </span>
                          <p className="text-[11px] text-selat-muted">
                            Portal: {formatRoomFreshness(rm)}
                          </p>
                        </div>
                      ) : (
                        formatRoomFreshness(rm)
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleTempClose(rm)}
                          title={
                            rm.is_temporarily_closed
                              ? "Buka kembali ruang"
                              : "Tutup sementara ruang"
                          }
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-selat-border bg-white px-2.5 py-1.5 text-xs font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                        >
                          {rm.is_temporarily_closed ? (
                            <>
                              <Unlock
                                className="h-3.5 w-3.5 text-[#146343]"
                                aria-hidden
                              />
                              <span>Buka ruang</span>
                            </>
                          ) : (
                            <>
                              <Lock
                                className="h-3.5 w-3.5 text-[#7A4E00]"
                                aria-hidden
                              />
                              <span>Tutup sementara</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditRoom(rm)}
                          aria-label={`Edit ${rm.name}`}
                          title="Edit atribut & jadwal ruang"
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy hover:bg-[#EBF6FD]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRequestDeleteRoom(rm)}
                          aria-label={`Hapus ${rm.name}`}
                          title="Hapus ruang"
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
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-selat-navy">
                    {rm.name}
                  </p>
                  <p className="truncate text-xs font-medium text-selat-muted">
                    {rm.building_location}
                  </p>
                </div>
                <StatusBadge status={rm.status} size="sm" />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-selat-navy">
                  {rm.occupancy_count !== null
                    ? `${rm.occupancy_count} / ${rm.capacity} orang (${rm.occupancy_pct}%)`
                    : rm.connection_status === "terhubung" &&
                        typeof rm.last_occupancy_count === "number"
                      ? `${rm.last_occupancy_count} / ${rm.capacity} orang (sensor live)`
                      : `-- / ${rm.capacity} orang`}
                </span>
                <span className="font-medium text-selat-muted">
                  {rm.status === "Tutup" &&
                  rm.connection_status === "terhubung" &&
                  rm.last_captured_at
                    ? `${formatWibTime(rm.last_captured_at)} · ${formatRoomFreshness(rm)}`
                    : formatRoomFreshness(rm)}
                </span>
              </div>

              <div className="mt-2.5">
                <ConnectionBadge
                  status={rm.connection_status}
                  label={rm.connection_label}
                  agentId={rm.agent_instance_id}
                />
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#EBF3FA] pt-3">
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
                      <span>Buka ruang</span>
                    </>
                  ) : (
                    <>
                      <Lock
                        className="h-3.5 w-3.5 text-[#7A4E00]"
                        aria-hidden
                      />
                      <span>Tutup sementara</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onEditRoom(rm)}
                  aria-label={`Edit ${rm.name}`}
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy hover:bg-[#EBF6FD]"
                >
                  <Pencil className="h-4 w-4" aria-hidden />
                </button>

                <button
                  type="button"
                  onClick={() => onRequestDeleteRoom(rm)}
                  aria-label={`Hapus ${rm.name}`}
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
