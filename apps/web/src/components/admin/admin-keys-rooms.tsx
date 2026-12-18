"use client";

import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  Copy,
  FileEdit,
  Globe,
  ImageIcon,
  ImageOff,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RotateCw,
  ShieldAlert,
  Trash2,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { ConnectionBadge } from "@/components/admin/connection-badge";
import { PublicationBadge } from "@/components/admin/publication-badge";
import { rotateFacultyApiKey } from "@/lib/admin-api";
import { formatWibTime } from "@/lib/status-engine";
import { LOCALE_TAG, type Language } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-context";
import { peopleCount, translateEngineLabel } from "@/lib/i18n/labels";
import type {
  AdminEditablePublicationStatus,
  AdminOperatorSession,
  FacultyApiKeyCreated,
  FacultyApiKeyMasked,
  Room,
} from "@/lib/types";

function formatShortDate(iso: string, language: Language): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "--";
  return new Intl.DateTimeFormat(LOCALE_TAG[language], {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export function AdminKeysAndRoomsPanel({
  admin,
  rooms,
  apiKeys,
  newlyCreatedKey,
  onKeyRotated,
  onDismissCreatedKey,
  onGoAddRoom,
  onToggleTempClose,
  onChangePublicationStatus,
  onEditRoom,
  onRequestDeleteRoom,
}: {
  admin: AdminOperatorSession;
  rooms: Room[];
  apiKeys: FacultyApiKeyMasked[];
  newlyCreatedKey: FacultyApiKeyCreated | null;
  onKeyRotated: (created: FacultyApiKeyCreated) => void;
  onDismissCreatedKey: () => void;
  onGoAddRoom: () => void;
  onToggleTempClose: (room: Room) => void;
  onChangePublicationStatus: (
    room: Room,
    nextStatus: AdminEditablePublicationStatus
  ) => void;
  onEditRoom: (room: Room) => void;
  onRequestDeleteRoom: (room: Room) => void;
}) {
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);
  const [confirmText, setConfirmText] = useState<string>("");
  const [isRotating, setIsRotating] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const { language, tr } = useLanguage();

  const activeKey = apiKeys.find((k) => k.is_active) ?? null;
  const requiredConfirmWord = admin.faculty.short_name;
  const canConfirmReset =
    confirmText.trim().toLowerCase() === requiredConfirmWord.toLowerCase();

  async function performRotate() {
    setIsRotating(true);
    try {
      const created = await rotateFacultyApiKey(
        admin,
        `Kunci Edge Agent ${admin.faculty.short_name}`
      );
      onKeyRotated(created);
      setConfirmResetOpen(false);
      setConfirmText("");
      toast.success(
        tr(
          `Kunci API ${admin.faculty.short_name} baru berhasil dibuat. Simpan sekarang sebelum ditutup.`,
          `New ${admin.faculty.short_name} API key created. Save it now before you close this.`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr("Gagal mereset kunci API fakultas.", "Couldn't reset the faculty API key.")
      );
    } finally {
      setIsRotating(false);
    }
  }

  async function handleCopyPlaintext(key: string) {
    try {
      await navigator.clipboard.writeText(key);
      setCopied(true);
      toast.success(
        tr(
          "Kunci API fakultas berhasil disalin ke papan klip.",
          "Faculty API key copied to clipboard."
        )
      );
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error(
        tr(
          "Gagal menyalin otomatis. Salin teks kunci secara manual.",
          "Couldn't copy automatically. Please copy the key manually."
        )
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Header matching Figma A-03 (#406:3577) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            {tr("Ruang & kunci API", "Rooms & API keys")}
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed font-normal text-selat-muted">
            {tr(
              "Satu Kunci API Fakultas mewakili identitas",
              "A single Faculty API Key represents"
            )}{" "}
            <strong className="font-bold text-selat-navy">
              {admin.faculty.name} ({admin.faculty.short_name})
            </strong>{" "}
            {tr(
              "di seluruh komputer Edge Agent CCTV. Kunci lengkap hanya ditampilkan satu kali saat dibuat.",
              "on every CCTV Edge Agent computer. The full key is shown only once, when it's created."
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onGoAddRoom}
          className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
        >
          <Plus className="h-4 w-4" aria-hidden />
          <span>{tr("Tambah ruang", "Add room")}</span>
        </button>
      </div>

      {/* Figma A-02K: One-Time Plaintext Key Reveal Card when newly generated */}
      {newlyCreatedKey && (
        <section
          aria-label={tr("Kunci API baru ditampilkan satu kali", "New API key, shown once")}
          className="selat-card rounded-2xl border-2 border-[#0C7BB8] p-6 sm:p-7"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#146343]">
            <span
              className="h-2.5 w-2.5 rounded-full bg-[#239B68]"
              aria-hidden="true"
            />
            <span>
              {tr(
                `Kunci API Fakultas ${newlyCreatedKey.faculty_short_name} berhasil diterbitkan`,
                `${newlyCreatedKey.faculty_short_name} Faculty API key issued`
              )}
            </span>
          </div>

          <h2 className="mt-2 text-xl font-bold text-selat-navy sm:text-2xl">
            {tr("Simpan kunci API fakultas ini sekarang", "Save this faculty API key now")}
          </h2>
          <p className="mt-1 text-sm font-medium text-selat-muted">
            {tr(
              `Tempel kunci ini di aplikasi Selat Edge Agent pada PC yang terhubung ke kamera ruang ${admin.faculty.short_name}. Edge Agent akan otomatis mengenali daftar ruang fakultas Anda.`,
              `Paste this key into the Selat Edge Agent app on the PC connected to the ${admin.faculty.short_name} room cameras. The Edge Agent will pick up your faculty's room list automatically.`
            )}
          </p>

          <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-selat-border bg-[#F7FBFE] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <code className="overflow-x-auto font-mono text-sm font-semibold break-all text-selat-navy">
              {newlyCreatedKey.plaintext_key}
            </code>
            <button
              type="button"
              onClick={() =>
                void handleCopyPlaintext(newlyCreatedKey.plaintext_key)
              }
              className="selat-btn-primary inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" aria-hidden />
                  <span>{tr("Tersalin", "Copied")}</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden />
                  <span>{tr("Salin kunci", "Copy key")}</span>
                </>
              )}
            </button>
          </div>

          {/* Amber Warning Box verbatim from Figma A-02K (#406:3552) */}
          <div className="mt-4 rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-4 py-3.5">
            <p className="text-sm font-bold text-[#7A4E00]">
              {tr("Kunci hanya ditampilkan sekali", "This key is shown only once")}
            </p>
            <p className="mt-0.5 text-[13px] leading-relaxed font-medium text-[#7A4E00]">
              {tr(
                "Setelah kotak ini ditutup, kunci lengkap tidak bisa dilihat lagi karena server hanya menyimpan nilai hash SHA-256. Jika hilang, buat kunci baru lewat tombol Reset kunci di bawah.",
                "Once you close this box, the full key can't be viewed again because the server only stores its SHA-256 hash. If you lose it, create a new one with the Reset key button below."
              )}
            </p>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onDismissCreatedKey}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white px-4 py-2 text-sm font-semibold text-selat-navy hover:bg-selat-input"
            >
              {tr("Saya sudah menyimpan kunci", "I've saved the key")}
            </button>
          </div>
        </section>
      )}

      {/* Active Masked Faculty API Key Card */}
      <section
        aria-labelledby="heading-kunci-fakultas"
        className="selat-card rounded-2xl p-6"
      >
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#0C7BB8]" aria-hidden />
              <h2
                id="heading-kunci-fakultas"
                className="text-base font-bold text-selat-navy"
              >
                {tr(
                  `Kunci API Fakultas ${admin.faculty.short_name}`,
                  `${admin.faculty.short_name} Faculty API Key`
                )}
              </h2>
              {activeKey ? (
                <span className="rounded-full bg-[#E3F6EE] px-2.5 py-0.5 text-xs font-bold text-[#146343]">
                  {tr("Aktif", "Active")}
                </span>
              ) : (
                <span className="rounded-full bg-[#FFF4D6] px-2.5 py-0.5 text-xs font-bold text-[#7A4E00]">
                  {tr("Belum dibuat", "Not created yet")}
                </span>
              )}
            </div>

            {activeKey ? (
              <>
                <code className="block w-fit max-w-full rounded-lg border border-selat-border bg-[#F7FBFE] px-3 py-1.5 font-mono text-sm font-semibold break-all text-selat-navy">
                  {activeKey.key_masked}
                </code>
                <p className="text-xs font-medium text-selat-muted">
                  {tr("Dibuat", "Created")}{" "}
                  {formatShortDate(activeKey.created_at, language)} ·{" "}
                  {tr("Terakhir dipakai Edge Agent:", "Last used by Edge Agent:")}{" "}
                  <strong className="font-semibold text-selat-navy">
                    {activeKey.last_used_at
                      ? formatWibTime(activeKey.last_used_at)
                      : tr("Belum pernah dipakai", "Never used")}
                  </strong>
                </p>
              </>
            ) : (
              <p className="text-sm font-medium text-selat-muted">
                {tr(
                  `Belum ada kunci API aktif untuk ${admin.faculty.name}. Buat kunci sekarang untuk menghubungkan Edge Agent CCTV.`,
                  `${admin.faculty.name} doesn't have an active API key yet. Create one now to connect the CCTV Edge Agent.`
                )}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeKey ? (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-4 py-2 text-xs font-bold text-[#B4232E] transition-colors hover:bg-[#FAD8DB]"
              >
                <RotateCw className="h-4 w-4" aria-hidden />
                <span>{tr("Reset kunci fakultas", "Reset faculty key")}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isRotating}
                onClick={() => void performRotate()}
                className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
              >
                <KeyRound className="h-4 w-4" aria-hidden />
                <span>
                  {isRotating
                    ? tr("Membuat kunci...", "Creating key...")
                    : tr("Buat kunci API fakultas", "Create faculty API key")}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Rooms & CCTV Pairing Status Table */}
      <section aria-labelledby="heading-tabel-koneksi-ruang">
        <h2
          id="heading-tabel-koneksi-ruang"
          className="mb-3 text-base font-bold text-selat-navy"
        >
          {tr(
            `Daftar ruang & status pasangan kamera (${rooms.length} ruang)`,
            `Rooms & camera pairing status (${rooms.length} ${rooms.length === 1 ? "room" : "rooms"})`
          )}
        </h2>

        <div className="selat-card hidden overflow-hidden rounded-2xl md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[940px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#DDE7F0] bg-[#F7FBFE] text-sm font-bold text-selat-muted">
                  <th className="py-3.5 pr-4 pl-7">{tr("Ruang", "Room")}</th>
                  <th className="whitespace-nowrap px-4 py-3.5">{tr("Kapasitas & jam hari ini", "Capacity & today's hours")}</th>
                  <th className="whitespace-nowrap px-4 py-3.5">{tr("Status CCTV / Edge Agent", "CCTV / Edge Agent status")}</th>
                  <th className="whitespace-nowrap px-4 py-3.5">{tr("Kiriman terakhir", "Last update")}</th>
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
                    <td className="whitespace-nowrap px-4 py-4">
                      <p className="font-semibold text-selat-navy">
                        {peopleCount(rm.capacity, language)}
                      </p>
                      <p className="text-xs font-medium text-selat-muted">
                        {translateEngineLabel(
                          rm.today_hours_label || "08.00 - 20.00",
                          language
                        )}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col items-start gap-1.5">
                        <PublicationBadge status={rm.publication_status} size="sm" />
                        <ConnectionBadge
                          status={rm.connection_status}
                          label={rm.connection_label}
                        />
                        {rm.agent_instance_id && (
                          <p className="pl-1 font-mono text-[11px] text-selat-muted">
                            {rm.agent_instance_id}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-selat-muted">
                      {rm.last_captured_at ? (
                        <div>
                          <span className="font-semibold text-selat-navy">
                            {formatWibTime(rm.last_captured_at)}
                          </span>
                          {typeof rm.last_occupancy_count === "number" && (
                            <p className="text-[11px] font-semibold text-[#0A699E]">
                              {tr("Terdeteksi:", "Detected:")}{" "}
                              {peopleCount(rm.last_occupancy_count, language)}
                            </p>
                          )}
                        </div>
                      ) : (
                        tr("Belum pernah mengirim", "Nothing sent yet")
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
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy hover:bg-[#EBF6FD]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteRoom(rm)}
                          aria-label={tr(`Hapus ${rm.name}`, `Delete ${rm.name}`)}
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-[#FDECEC] hover:text-[#B4232E]"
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
                <span className="shrink-0 text-xs font-bold text-selat-navy">
                  {peopleCount(rm.capacity, language)}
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

              <p className="mt-2 text-xs font-medium text-selat-muted">
                {tr("Kiriman terakhir:", "Last update:")}{" "}
                {rm.last_captured_at
                  ? `${formatWibTime(rm.last_captured_at)}${typeof rm.last_occupancy_count === "number" ? ` (${peopleCount(rm.last_occupancy_count, language)})` : ""}`
                  : tr("Belum pernah mengirim", "Nothing sent yet")}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EBF3FA] pt-3">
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
                  className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-selat-border bg-white px-3 py-1.5 text-xs font-semibold text-selat-navy"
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
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy"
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

      {/* Guidance Note matching Figma A-03 (#406:3660) */}
      <div className="selat-card rounded-xl p-4">
        <p className="text-sm font-bold text-selat-navy">
          {tr("Kapan perlu reset kunci?", "When should you reset the key?")}
        </p>
        <p className="mt-1 text-[13px] leading-relaxed font-medium text-selat-muted">
          {tr(
            "Jika kunci API fakultas hilang atau diduga bocor. Kunci lama langsung tidak berlaku, sehingga Edge Agent di komputer CCTV fakultas akan berhenti mengirim data sampai kunci baru ditempel.",
            "If the faculty API key is lost or you suspect it has leaked. The old key stops working immediately, so Edge Agents on the faculty's CCTV computers will stop sending data until the new key is pasted in."
          )}
        </p>
      </div>

      {/* Figma A-03B: Type-to-Confirm Reset Key Modal */}
      <Dialog.Root
        open={confirmResetOpen}
        onOpenChange={(open) => {
          setConfirmResetOpen(open);
          if (!open) setConfirmText("");
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/45 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-selat-border bg-white p-7 shadow-xl focus:outline-none">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDECEC] text-[#B4232E]">
                <ShieldAlert className="h-5 w-5" aria-hidden />
              </div>
              <Dialog.Title className="text-xl font-bold text-selat-navy">
                {tr(
                  `Reset kunci API ${admin.faculty.short_name}?`,
                  `Reset the ${admin.faculty.short_name} API key?`
                )}
              </Dialog.Title>
            </div>

            <Dialog.Description className="mt-3 text-sm leading-relaxed font-medium text-selat-muted">
              {tr(
                `Kunci lama langsung tidak berlaku. Seluruh Edge Agent di ${admin.faculty.name} akan berhenti mengirim data sampai kunci baru ditempel, dan ruang akan tampil sebagai Tidak Ada Data Terkini setelah 15 menit.`,
                `The old key stops working immediately. Every Edge Agent at ${admin.faculty.name} will stop sending data until the new key is pasted in, and rooms will show as No recent data after 15 minutes.`
              )}
            </Dialog.Description>

            <div className="mt-4">
              <label
                htmlFor="confirm-reset-faculty"
                className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
              >
                {tr("Ketik", "Type")}{" "}
                <span className="font-mono font-bold text-[#B4232E]">
                  {requiredConfirmWord}
                </span>{" "}
                {tr("untuk melanjutkan", "to continue")}
              </label>
              <input
                id="confirm-reset-faculty"
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={requiredConfirmWord}
                className="min-h-[44px] w-full rounded-[10px] border border-selat-border bg-white px-3.5 text-base font-medium text-selat-navy focus:border-selat-action"
              />
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white px-4 py-2 text-sm font-semibold text-selat-navy hover:bg-selat-input"
                >
                  {tr("Batal", "Cancel")}
                </button>
              </Dialog.Close>
              <button
                type="button"
                disabled={!canConfirmReset || isRotating}
                onClick={() => void performRotate()}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-[#B4232E] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#991B25] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isRotating
                  ? tr("Mereset kunci...", "Resetting key...")
                  : tr("Ya, reset & buat kunci baru", "Yes, reset & create a new key")}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
