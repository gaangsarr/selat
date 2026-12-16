"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { updateFacultyPrivacy } from "@/lib/admin-api";
import { cn } from "@/lib/utils";
import type { AdminOperatorSession, Room } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/language-context";

interface AdminPrivacyPanelProps {
  admin: AdminOperatorSession;
  rooms: Room[];
  onPrivacyChanged: (requireCampusLogin: boolean) => void;
}

export function AdminPrivacyPanel({
  admin,
  rooms,
  onPrivacyChanged,
}: AdminPrivacyPanelProps) {
  const { tr } = useLanguage();
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isPrivate = Boolean(admin.faculty.require_campus_login);
  const domain = admin.faculty.campus_email_domain || "ui.ac.id";
  const campusSlug = admin.faculty.campus_slug || "ui";

  async function handleTogglePrivacy(nextValue: boolean) {
    if (isSaving || nextValue === isPrivate) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const result = await updateFacultyPrivacy(admin, nextValue);
      onPrivacyChanged(result.require_campus_login);
      toast.success(
        result.require_campus_login
          ? tr(
              `Mode privat aktif: daftar ruang ${admin.faculty.short_name} kini hanya tampil untuk akun terverifikasi @${domain}.`,
              `Private mode is on: ${admin.faculty.short_name} rooms are now visible only to verified @${domain} accounts.`
            )
          : tr(
              `Mode publik aktif: daftar ruang ${admin.faculty.short_name} kembali tampil di pencarian kampus.`,
              `Public mode is on: ${admin.faculty.short_name} rooms are visible in campus search again.`
            )
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : tr(
              "Gagal memperbarui pengaturan privasi fakultas.",
              "Couldn't update the faculty privacy setting."
            );
      setSaveError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-selat-navy sm:text-[26px]">
            {tr("Privasi dan akses daftar ruang", "Room list privacy & access")}
          </h1>
          <p className="mt-1 max-w-2xl text-sm font-medium text-selat-muted">
            {tr("Atur apakah daftar ruang milik", "Choose whether the room list for")}{" "}
            <strong className="font-bold text-selat-navy">
              {admin.faculty.name}
            </strong>{" "}
            {tr(
              "dapat dilihat sebelum masuk, atau dibatasi khusus sivitas dengan email terverifikasi",
              "is visible before signing in, or limited to campus members with a verified"
            )}{" "}
            <span className="font-mono font-semibold text-selat-navy">
              @{domain}
            </span>
            {tr(".", " email.")}
          </p>
        </div>

        <Link
          href={`/kampus/${campusSlug}`}
          target="_blank"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-semibold text-selat-link transition-colors hover:border-selat-border-strong hover:bg-[#EBF6FD]"
        >
          <span>{tr("Lihat halaman kampus", "View campus page")}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </header>

      {saveError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-[#F8C6CA] bg-[#FDECEC] p-4 text-sm font-medium text-[#B4232E]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">
              {tr("Pengaturan privasi belum tersimpan", "Privacy setting wasn't saved")}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed">{saveError}</p>
          </div>
        </div>
      )}

      {/* Primary Privacy Mode Switch Card */}
      <section
        aria-labelledby="heading-mode-privasi"
        className="selat-card rounded-3xl p-5 sm:p-7"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold",
                  isPrivate
                    ? "border-[#B4E1FA] bg-[#DDF3FD] text-[#0A699E]"
                    : "border-[#B8E8D4] bg-[#E3F6EE] text-[#146343]"
                )}
              >
                {isPrivate ? (
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isPrivate
                    ? tr("Privat: wajib login kampus", "Private: campus sign-in required")
                    : tr("Publik: terbuka di pencarian", "Public: visible in search")}
                </span>
              </span>
              <span className="text-xs font-semibold text-selat-subtle">
                {tr(`${rooms.length} ruang terdaftar`, `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"} registered`)}
              </span>
            </div>

            <h2
              id="heading-mode-privasi"
              className="mt-3 text-lg font-extrabold text-selat-navy"
            >
              {tr(
                "Sembunyikan daftar ruang sebelum verifikasi email kampus",
                "Hide the room list until campus email is verified"
              )}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed font-medium text-selat-muted">
              {tr(
                "Saat aktif, pengunjung di halaman pencarian kampus hanya melihat bahwa unit",
                "When this is on, visitors to the campus search page only see that"
              )}{" "}
              <strong className="font-bold text-selat-navy">
                {admin.faculty.short_name}
              </strong>{" "}
              {tr(
                "sudah terdaftar di SELAT beserta tombol Masuk atau Daftar. Daftar ruang dan jumlah okupansi baru terbuka setelah pengguna login dengan akun",
                "is on SELAT, along with a Sign in or Sign up button. The room list and occupancy only appear after someone signs in with an"
              )}{" "}
              <span className="font-mono font-semibold text-selat-navy">
                @{domain}
              </span>
              {tr(".", " account.")}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3 self-start sm:self-center">
            <button
              type="button"
              role="switch"
              aria-checked={isPrivate}
              aria-label={tr(
                "Aktifkan wajib verifikasi email kampus untuk melihat daftar ruang",
                "Require campus email verification to view the room list"
              )}
              disabled={isSaving}
              onClick={() => void handleTogglePrivacy(!isPrivate)}
              className={cn(
                "relative inline-flex h-11 w-[72px] shrink-0 cursor-pointer items-center rounded-full border-2 p-1 transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                isPrivate
                  ? "border-[#0C7BB8] bg-[#0C7BB8]"
                  : "border-[#94A3B8] bg-[#CBD5E1]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-8 w-8 rounded-full bg-white shadow-sm transition-transform duration-200",
                  isPrivate ? "translate-x-7" : "translate-x-0"
                )}
              />
            </button>
            <span className="min-w-[68px] text-sm font-bold text-selat-navy">
              {isSaving
                ? tr("Menyimpan...", "Saving...")
                : isPrivate
                  ? tr("Aktif", "On")
                  : tr("Nonaktif", "Off")}
            </span>
          </div>
        </div>

        {/* Mode Selector Buttons for Clear 1-Click Choice */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-[#E6F1FA] pt-5 md:grid-cols-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleTogglePrivacy(false)}
            aria-pressed={!isPrivate}
            className={cn(
              "flex min-h-[84px] cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60",
              !isPrivate
                ? "border-[#146343] bg-[#F2FBF7] ring-2 ring-[#146343]/15"
                : "border-selat-border bg-white hover:border-selat-border-strong hover:bg-[#F7FBFE]"
            )}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-extrabold text-selat-navy">
                <Globe className="h-4 w-4 text-[#146343]" aria-hidden="true" />
                <span>{tr("Terbuka untuk publik", "Open to the public")}</span>
              </span>
              {!isPrivate && (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[#146343]"
                  aria-hidden="true"
                />
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed font-medium text-selat-muted">
              {tr(
                `Siapa pun yang mencari ${admin.faculty.campus_name} di SELAT dapat langsung melihat daftar ruang dan status keramaian ${admin.faculty.short_name}.`,
                `Anyone who looks up ${admin.faculty.campus_name} on SELAT can see the ${admin.faculty.short_name} room list and how busy each room is.`
              )}
            </p>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleTogglePrivacy(true)}
            aria-pressed={isPrivate}
            className={cn(
              "flex min-h-[84px] cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60",
              isPrivate
                ? "border-[#0C7BB8] bg-[#EEF8FE] ring-2 ring-[#0C7BB8]/20"
                : "border-selat-border bg-white hover:border-selat-border-strong hover:bg-[#F7FBFE]"
            )}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-extrabold text-selat-navy">
                <Lock className="h-4 w-4 text-[#0C7BB8]" aria-hidden="true" />
                <span>{tr(`Khusus sivitas @${domain}`, `@${domain} members only`)}</span>
              </span>
              {isPrivate && (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[#0C7BB8]"
                  aria-hidden="true"
                />
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed font-medium text-selat-muted">
              {tr(
                `Daftar ruang dikunci di level database (RLS). Hanya akun Supabase Auth terverifikasi dengan email @${domain} dan admin unit ini yang bisa membukanya.`,
                `The room list is locked at the database level (RLS). Only verified Supabase Auth accounts with an @${domain} email and this unit's admins can open it.`
              )}
            </p>
          </button>
        </div>
      </section>

      {/* Live Preview + Technical Guarantee Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Live Visitor Preview */}
        <section
          aria-labelledby="heading-pratinjau-pengunjung"
          className="selat-card rounded-3xl p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="heading-pratinjau-pengunjung"
              className="text-base font-extrabold text-selat-navy"
            >
              {tr(
                "Pratinjau tampilan bagi pengunjung belum masuk",
                "What signed-out visitors see"
              )}
            </h2>
            <span className="rounded-lg bg-[#F1F8FD] px-2.5 py-1 text-[11px] font-bold text-selat-muted">
              /kampus/{campusSlug}
            </span>
          </div>

          <div className="mt-4 rounded-2xl border border-[#DCEEFB] bg-[#F7FBFE] p-4 sm:p-5">
            {isPrivate ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DDF3FD] text-[#0A699E]">
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-selat-navy">
                      {tr(
                        `${admin.faculty.name} terdaftar di SELAT`,
                        `${admin.faculty.name} is on SELAT`
                      )}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed font-medium text-selat-muted">
                      {tr(
                        "Daftar ruang dan okupansi dibatasi khusus sivitas terverifikasi",
                        "The room list and occupancy are limited to verified"
                      )}{" "}
                      <span className="font-mono font-semibold text-selat-navy">
                        @{domain}
                      </span>
                      {tr(".", " members.")}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#0C7BB8] px-3.5 py-2 text-xs font-semibold text-white">
                  {tr("Masuk / Daftar", "Sign in / Sign up")}
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-extrabold text-selat-navy">
                    {admin.faculty.name}
                  </p>
                  <span className="rounded-full bg-[#E3F6EE] px-2.5 py-0.5 text-xs font-bold text-[#146343]">
                    {tr("Publik", "Public")}
                  </span>
                </div>
                <p className="text-xs font-medium text-selat-muted">
                  {rooms.length > 0
                    ? tr(
                        `${rooms.length} ruang (seperti ${rooms[0].name}) langsung terlihat oleh pengunjung tanpa perlu masuk terlebih dahulu.`,
                        `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"} (such as ${rooms[0].name}) ${rooms.length === 1 ? "is" : "are"} visible to visitors without signing in.`
                      )
                    : tr(
                        "Belum ada ruang terdaftar. Tambahkan ruang di menu Tambah ruang untuk mulai menampilkannya.",
                        "No rooms registered yet. Add one from the Add room menu to start showing it."
                      )}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Technical Guarantee Summary */}
        <section
          aria-labelledby="heading-jaminan-rls"
          className="rounded-3xl border border-selat-border bg-white p-5 sm:p-6"
        >
          <div className="flex items-center gap-2 text-selat-navy">
            <ShieldCheck className="h-5 w-5 text-[#146343]" aria-hidden="true" />
            <h2 id="heading-jaminan-rls" className="text-base font-extrabold">
              {tr("Penegakan keamanan data", "How data is protected")}
            </h2>
          </div>

          <dl className="mt-4 space-y-3 text-xs leading-relaxed">
            <div className="rounded-xl bg-[#F7FBFE] p-3">
              <dt className="font-bold text-selat-navy">
                {tr("Domain akademik yang diterima", "Accepted academic domains")}
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#0A699E]">
                @{domain} {tr("dan", "and")} *.{domain}
              </dd>
            </div>
            <div className="rounded-xl bg-[#F7FBFE] p-3">
              <dt className="font-bold text-selat-navy">
                {tr("Perlindungan di level database", "Database-level protection")}
              </dt>
              <dd className="mt-0.5 font-medium text-selat-muted">
                {tr(
                  "Kebijakan Row-Level Security (RLS) memblokir query ke tabel ruang dan log okupansi jika token sesi tidak cocok dengan domain kampus.",
                  "Row-Level Security (RLS) policies block queries to the room and occupancy log tables when the session token doesn't match the campus domain."
                )}
              </dd>
            </div>
            <div className="rounded-xl bg-[#F7FBFE] p-3">
              <dt className="font-bold text-selat-navy">
                {tr("Edge Agent tetap berjalan normal", "Edge Agent keeps running as usual")}
              </dt>
              <dd className="mt-0.5 font-medium text-selat-muted">
                {tr(
                  "Mengubah mode privasi tidak memutus pengiriman angka dari PC kampus dan berlaku seketika tanpa restart.",
                  "Changing the privacy mode doesn't interrupt counts sent from campus PCs, and it takes effect immediately without a restart."
                )}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
