"use client";

import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  Copy,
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
import { rotateFacultyApiKey } from "@/lib/admin-api";
import { formatWibTime } from "@/lib/status-engine";
import type {
  AdminOperatorSession,
  FacultyApiKeyCreated,
  FacultyApiKeyMasked,
  Room,
} from "@/lib/types";

function formatShortDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "--";
  return new Intl.DateTimeFormat("id-ID", {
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
  onEditRoom: (room: Room) => void;
  onRequestDeleteRoom: (room: Room) => void;
}) {
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);
  const [confirmText, setConfirmText] = useState<string>("");
  const [isRotating, setIsRotating] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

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
        `Kunci API ${admin.faculty.short_name} baru berhasil dibuat. Simpan sekarang sebelum ditutup.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mereset kunci API fakultas."
      );
    } finally {
      setIsRotating(false);
    }
  }

  async function handleCopyPlaintext(key: string) {
    try {
      await navigator.clipboard.writeText(key);
      setCopied(true);
      toast.success("Kunci API fakultas berhasil disalin ke papan klip.");
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Gagal menyalin otomatis. Salin teks kunci secara manual.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Header matching Figma A-03 (#406:3577) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            Ruang & kunci API
          </h1>
          <p className="mt-1 max-w-2xl text-sm font-medium text-selat-muted">
            Satu Kunci API Fakultas mewakili identitas{" "}
            <strong className="font-bold text-selat-navy">
              {admin.faculty.name} ({admin.faculty.short_name})
            </strong>{" "}
            di seluruh komputer Edge Agent CCTV. Kunci lengkap hanya ditampilkan
            satu kali saat dibuat.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoAddRoom}
          className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
        >
          <Plus className="h-4 w-4" aria-hidden />
          <span>Tambah ruang</span>
        </button>
      </div>

      {/* Figma A-02K: One-Time Plaintext Key Reveal Card when newly generated */}
      {newlyCreatedKey && (
        <section
          aria-label="Kunci API baru ditampilkan satu kali"
          className="selat-card rounded-2xl border-2 border-[#0C7BB8] p-6 sm:p-7"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#146343]">
            <span
              className="h-2.5 w-2.5 rounded-full bg-[#239B68]"
              aria-hidden="true"
            />
            <span>
              Kunci API Fakultas {newlyCreatedKey.faculty_short_name} berhasil
              diterbitkan
            </span>
          </div>

          <h2 className="mt-2 text-xl font-bold text-selat-navy sm:text-2xl">
            Simpan kunci API fakultas ini sekarang
          </h2>
          <p className="mt-1 text-sm font-medium text-selat-muted">
            Tempel kunci ini di aplikasi Selat Edge Agent pada PC yang terhubung
            ke kamera ruang {admin.faculty.short_name}. Edge Agent akan otomatis
            mengenali daftar ruang fakultas Anda.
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
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden />
                  <span>Salin kunci</span>
                </>
              )}
            </button>
          </div>

          {/* Amber Warning Box verbatim from Figma A-02K (#406:3552) */}
          <div className="mt-4 rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-4 py-3.5">
            <p className="text-sm font-bold text-[#7A4E00]">
              Kunci hanya ditampilkan sekali
            </p>
            <p className="mt-0.5 text-[13px] leading-relaxed font-medium text-[#7A4E00]">
              Setelah kotak ini ditutup, kunci lengkap tidak bisa dilihat lagi
              karena server hanya menyimpan nilai hash SHA-256. Jika hilang,
              buat kunci baru lewat tombol Reset kunci di bawah.
            </p>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onDismissCreatedKey}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white px-4 py-2 text-sm font-semibold text-selat-navy hover:bg-selat-input"
            >
              Saya sudah menyimpan kunci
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
                className="text-base font-extrabold text-selat-navy"
              >
                Kunci API Fakultas {admin.faculty.short_name}
              </h2>
              {activeKey ? (
                <span className="rounded-full bg-[#E3F6EE] px-2.5 py-0.5 text-xs font-bold text-[#146343]">
                  Aktif
                </span>
              ) : (
                <span className="rounded-full bg-[#FFF4D6] px-2.5 py-0.5 text-xs font-bold text-[#7A4E00]">
                  Belum dibuat
                </span>
              )}
            </div>

            {activeKey ? (
              <>
                <p className="font-mono text-sm font-semibold break-all text-selat-navy sm:text-base">
                  {activeKey.key_masked}
                </p>
                <p className="text-xs font-medium text-selat-muted">
                  Dibuat {formatShortDate(activeKey.created_at)} · Terakhir
                  dipakai Edge Agent:{" "}
                  <strong className="font-semibold text-selat-navy">
                    {activeKey.last_used_at
                      ? formatWibTime(activeKey.last_used_at)
                      : "Belum pernah dipakai"}
                  </strong>
                </p>
              </>
            ) : (
              <p className="text-sm font-medium text-selat-muted">
                Belum ada kunci API aktif untuk {admin.faculty.name}. Buat kunci
                sekarang untuk menghubungkan Edge Agent CCTV.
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
                <span>Reset kunci fakultas</span>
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
                  {isRotating ? "Membuat kunci..." : "Buat kunci API fakultas"}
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
          className="mb-3 text-base font-extrabold text-selat-navy"
        >
          Daftar ruang & status pasangan kamera ({rooms.length} ruang)
        </h2>

        <div className="selat-card hidden overflow-hidden rounded-2xl md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EBF3FA] bg-[#F7FBFE] text-xs font-bold text-selat-muted">
                  <th className="px-5 py-3.5">Ruang</th>
                  <th className="px-4 py-3.5">Kapasitas & jam hari ini</th>
                  <th className="px-4 py-3.5">Status CCTV / Edge Agent</th>
                  <th className="px-4 py-3.5">Kiriman terakhir</th>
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
                      <p className="font-semibold text-selat-navy">
                        {rm.capacity} kursi
                      </p>
                      <p className="text-xs font-medium text-selat-muted">
                        {rm.today_hours_label || "08.00 - 20.00"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <ConnectionBadge
                        status={rm.connection_status}
                        label={rm.connection_label}
                        agentId={rm.agent_instance_id}
                      />
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-selat-muted">
                      {rm.last_captured_at ? (
                        <div>
                          <span className="font-semibold text-selat-navy">
                            {formatWibTime(rm.last_captured_at)}
                          </span>
                          {typeof rm.last_occupancy_count === "number" && (
                            <p className="text-[11px] font-semibold text-[#0A699E]">
                              Terdeteksi: {rm.last_occupancy_count} orang
                            </p>
                          )}
                        </div>
                      ) : (
                        "Belum pernah mengirim"
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleTempClose(rm)}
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
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy hover:bg-[#EBF6FD]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteRoom(rm)}
                          aria-label={`Hapus ${rm.name}`}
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
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-selat-navy">
                    {rm.name}
                  </p>
                  <p className="truncate text-xs font-medium text-selat-muted">
                    {rm.building_location}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold text-selat-navy">
                  {rm.capacity} kursi
                </span>
              </div>

              <div className="mt-2.5">
                <ConnectionBadge
                  status={rm.connection_status}
                  label={rm.connection_label}
                  agentId={rm.agent_instance_id}
                />
              </div>

              <p className="mt-2 text-xs font-medium text-selat-muted">
                Kiriman terakhir:{" "}
                {rm.last_captured_at
                  ? `${formatWibTime(rm.last_captured_at)}${typeof rm.last_occupancy_count === "number" ? ` (${rm.last_occupancy_count} orang)` : ""}`
                  : "Belum pernah mengirim"}
              </p>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EBF3FA] pt-3">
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
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white text-selat-navy"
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

      {/* Guidance Note matching Figma A-03 (#406:3660) */}
      <div className="selat-card rounded-xl p-4">
        <p className="text-sm font-bold text-selat-navy">
          Kapan perlu reset kunci?
        </p>
        <p className="mt-1 text-[13px] leading-relaxed font-medium text-selat-muted">
          Jika kunci API fakultas hilang atau diduga bocor. Kunci lama langsung
          tidak berlaku, sehingga Edge Agent di komputer CCTV fakultas akan
          berhenti mengirim data sampai kunci baru ditempel.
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
                Reset kunci API {admin.faculty.short_name}?
              </Dialog.Title>
            </div>

            <Dialog.Description className="mt-3 text-sm leading-relaxed font-medium text-selat-muted">
              Kunci lama langsung tidak berlaku. Seluruh Edge Agent di{" "}
              {admin.faculty.name} akan berhenti mengirim data sampai kunci baru
              ditempel, dan ruang akan tampil sebagai Tidak Ada Data Terkini
              setelah 15 menit.
            </Dialog.Description>

            <div className="mt-4">
              <label
                htmlFor="confirm-reset-faculty"
                className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
              >
                Ketik{" "}
                <span className="font-mono font-bold text-[#B4232E]">
                  {requiredConfirmWord}
                </span>{" "}
                untuk melanjutkan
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
                  Batal
                </button>
              </Dialog.Close>
              <button
                type="button"
                disabled={!canConfirmReset || isRotating}
                onClick={() => void performRotate()}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-[#B4232E] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#991B25] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isRotating ? "Mereset kunci..." : "Ya, reset & buat kunci baru"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
