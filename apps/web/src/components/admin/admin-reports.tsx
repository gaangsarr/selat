"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, Lock, Unlock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ReportStatus, Room, RoomReport } from "@/lib/types";
import { LOCALE_TAG, type Language } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-context";
import { reportCategoryLabel, reportStatusLabel } from "@/lib/i18n/labels";

function formatReportTimestamp(iso: string, language: Language): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "--";
  const datePart = new Intl.DateTimeFormat(LOCALE_TAG[language], {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
  }).format(parsed);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(parsed);
  const normalizedTime =
    language === "id" ? timePart.replace(":", ".") : timePart.replace(".", ":");
  return `${datePart} · ${normalizedTime}`;
}

export function AdminReportsPanel({
  reports,
  rooms,
  onChangeReportStatus,
  onToggleRoomTempClose,
}: {
  reports: RoomReport[];
  rooms: Room[];
  onChangeReportStatus: (
    report: RoomReport,
    nextStatus: ReportStatus,
    adminNote?: string
  ) => Promise<void>;
  onToggleRoomTempClose: (room: Room) => void;
}) {
  const { language, tr } = useLanguage();
  const [filter, setFilter] = useState<"all" | ReportStatus>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const roomMap = useMemo(
    () => new Map(rooms.map((r) => [r.id, r])),
    [rooms]
  );

  const counts = useMemo(() => {
    return {
      all: reports.length,
      baru: reports.filter((r) => r.status === "baru").length,
      diproses: reports.filter((r) => r.status === "diproses").length,
      selesai: reports.filter((r) => r.status === "selesai").length,
    };
  }, [reports]);

  const visibleReports = useMemo(() => {
    if (filter === "all") return reports;
    return reports.filter((r) => r.status === filter);
  }, [filter, reports]);

  async function handleStatusUpdate(
    report: RoomReport,
    nextStatus: ReportStatus
  ) {
    setBusyId(report.id);
    try {
      await onChangeReportStatus(
        report,
        nextStatus,
        report.admin_note ?? undefined
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header matching Figma A-04 (#406:4100) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            {tr("Laporan kondisi", "Condition reports")}
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed font-normal text-selat-muted">
            {tr(
              "Laporan dari mahasiswa saat kondisi ruang tidak sesuai dengan Selat. Berguna untuk mengecek posisi kamera atau jadwal yang keliru.",
              "Reports from students when a room doesn't match what Selat shows. Useful for spotting a misaligned camera or a wrong schedule."
            )}
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label={tr("Filter status laporan", "Filter reports by status")}
        >
          {(
            [
              ["all", tr("Semua", "All"), counts.all],
              ["baru", reportStatusLabel("baru", language), counts.baru],
              ["diproses", reportStatusLabel("diproses", language), counts.diproses],
              ["selesai", reportStatusLabel("selesai", language), counts.selesai],
            ] as const
          ).map(([key, label, count]) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(key)}
                className={cn(
                  "inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-colors",
                  active
                    ? "border-[#0C7BB8] bg-[#EBF6FD] text-[#0A699E]"
                    : "border-selat-border bg-white text-selat-muted hover:text-selat-navy"
                )}
              >
                <span>{label}</span>
                <span className="rounded-full bg-selat-navy/8 px-1.5 py-0.5 text-[11px]">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Reports List matching Figma A-04 (#406:4103) */}
      <div>
        {visibleReports.length === 0 ? (
          <div className="selat-card flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E3F6EE] text-[#146343]">
              <CheckCircle2 className="h-5 w-5" aria-hidden />
            </div>
            <p className="mt-3 text-base font-bold text-selat-navy">
              {tr("Tidak ada laporan pada kategori ini", "No reports in this category")}
            </p>
            <p className="mt-1 text-xs font-medium text-selat-muted">
              {tr(
                "Laporan baru yang dikirim mahasiswa dari halaman detail ruang akan langsung muncul di sini.",
                "New reports that students send from a room's detail page will show up here right away."
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="selat-card hidden overflow-hidden rounded-2xl md:block">
              <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#DDE7F0] bg-[#F7FBFE] text-sm font-bold text-selat-muted">
                  <th className="py-3.5 pr-4 pl-7">{tr("Waktu", "Time")}</th>
                  <th className="px-4 py-3.5">{tr("Ruang", "Room")}</th>
                  <th className="px-4 py-3.5">{tr("Laporan", "Report")}</th>
                  <th className="px-4 py-3.5">{tr("Catatan mahasiswa", "Student note")}</th>
                  <th className="px-4 py-3.5">{tr("Status tiket", "Ticket status")}</th>
                  <th className="py-3.5 pr-7 pl-4 text-right whitespace-nowrap">{tr("Tindak lanjut cepat", "Quick actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE7F0] text-sm">
                {visibleReports.map((rep) => {
                  const targetRoom = roomMap.get(rep.room_id);
                  const isBusy = busyId === rep.id;

                  return (
                    <tr key={rep.id} className="hover:bg-[#F9FCFF]">
                      <td className="whitespace-nowrap py-4 pr-4 pl-7 text-selat-navy">
                        {formatReportTimestamp(rep.created_at, language)}
                      </td>
                      <td className="px-4 py-4">
                        <p className="font-semibold text-selat-navy">
                          {targetRoom?.name || rep.room_name}
                        </p>
                        {rep.reporter_email && (
                          <p className="mt-0.5 text-xs text-selat-subtle">
                            {tr("oleh", "by")} {rep.reporter_email}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4 text-selat-navy">
                        {reportCategoryLabel(rep.category, language)}
                      </td>
                      <td className="max-w-[280px] px-4 py-4 text-selat-muted">
                        {rep.note?.trim() ? rep.note : "--"}
                      </td>
                      <td className="px-4 py-4">
                        <div className="relative inline-flex items-center">
                          <select
                            aria-label={tr(
                            `Ubah status laporan ${rep.room_name}`,
                            `Change report status for ${rep.room_name}`
                          )}
                            disabled={isBusy}
                            value={rep.status}
                            onChange={(e) =>
                              void handleStatusUpdate(
                                rep,
                                e.target.value as ReportStatus
                              )
                            }
                            className={cn(
                              "h-8 cursor-pointer appearance-none rounded-full border py-0 pr-8 pl-3.5 text-xs font-semibold",
                              rep.status === "baru"
                                ? "border-[#F7DC9C] bg-[#FFF4D6] text-[#7A4E00]"
                                : rep.status === "diproses"
                                  ? "border-[#B4E1FA] bg-[#DDF3FD] text-[#0A699E]"
                                  : "border-[#B8E8D4] bg-[#E3F6EE] text-[#146343]"
                            )}
                          >
                            <option value="baru">{reportStatusLabel("baru", language)}</option>
                            <option value="diproses">{reportStatusLabel("diproses", language)}</option>
                            <option value="selesai">{reportStatusLabel("selesai", language)}</option>
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 opacity-70" aria-hidden />
                        </div>
                      </td>
                      <td className="py-4 pr-7 pl-4">
                        <div className="flex items-center justify-end gap-2">
                          {targetRoom && (
                            <button
                              type="button"
                              onClick={() => onToggleRoomTempClose(targetRoom)}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-selat-border bg-white px-3 text-xs font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                            >
                              {targetRoom.is_temporarily_closed ? (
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
                          )}

                          {rep.status !== "selesai" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleStatusUpdate(rep, "selesai")
                              }
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#E3F6EE] px-3 text-xs font-semibold text-[#146343] hover:bg-[#D0F0E2]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                              <span>{tr("Tandai selesai", "Mark as resolved")}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 md:hidden">
            {visibleReports.map((rep) => {
              const targetRoom = roomMap.get(rep.room_id);
              const isBusy = busyId === rep.id;
              return (
                <article key={rep.id} className="selat-card rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-selat-navy">
                        {targetRoom?.name || rep.room_name}
                      </p>
                      <p className="text-xs font-medium text-selat-subtle">
                        {formatReportTimestamp(rep.created_at, language)}
                      </p>
                    </div>
                    <div className="relative inline-flex shrink-0 items-center">
                    <select
                      aria-label={tr(
                            `Ubah status laporan ${rep.room_name}`,
                            `Change report status for ${rep.room_name}`
                          )}
                      disabled={isBusy}
                      value={rep.status}
                      onChange={(e) =>
                        void handleStatusUpdate(
                          rep,
                          e.target.value as ReportStatus
                        )
                      }
                      className={cn(
                        "h-8 cursor-pointer appearance-none rounded-full border py-0 pr-8 pl-3.5 text-xs font-semibold",
                        rep.status === "baru"
                          ? "border-[#F7DC9C] bg-[#FFF4D6] text-[#7A4E00]"
                          : rep.status === "diproses"
                            ? "border-[#B4E1FA] bg-[#DDF3FD] text-[#0A699E]"
                            : "border-[#B8E8D4] bg-[#E3F6EE] text-[#146343]"
                      )}
                    >
                      <option value="baru">{reportStatusLabel("baru", language)}</option>
                      <option value="diproses">{reportStatusLabel("diproses", language)}</option>
                      <option value="selesai">{reportStatusLabel("selesai", language)}</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 opacity-70" aria-hidden />
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs font-semibold text-selat-navy">
                    {reportCategoryLabel(rep.category, language)}
                  </p>
                  {rep.note?.trim() && (
                    <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted">
                      {rep.note}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#EBF3FA] pt-3">
                    {targetRoom && (
                      <button
                        type="button"
                        onClick={() => onToggleRoomTempClose(targetRoom)}
                        className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-selat-border bg-white px-3 py-1.5 text-xs font-semibold text-selat-navy"
                      >
                        {targetRoom.is_temporarily_closed ? (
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
                    )}

                    {rep.status !== "selesai" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusUpdate(rep, "selesai")}
                        className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-[#E3F6EE] px-3 py-1.5 text-xs font-bold text-[#146343]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                        <span>{tr("Tandai selesai", "Mark as resolved")}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          </>
        )}
      </div>

      {/* Verbatim Footer Note from Figma A-04 (#406:4151) */}
      <p className="text-xs font-medium text-selat-subtle">
        {tr(
          "Laporan tidak mengubah angka di Selat secara otomatis. Operator memutuskan tindak lanjutnya.",
          "Reports don't change the numbers in Selat automatically. The operator decides what to do next."
        )}
      </p>
    </div>
  );
}
