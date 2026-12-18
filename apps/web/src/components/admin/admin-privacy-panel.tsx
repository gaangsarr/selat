"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Building2,
  ExternalLink,
  Globe,
  Lock,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { updateFacultyPrivacy } from "@/lib/admin-api";
import { useLanguage } from "@/lib/i18n/language-context";
import { useMainPortalUrl } from "@/lib/use-main-portal-url";
import { cn } from "@/lib/utils";
import type { AdminOperatorSession, Room } from "@/lib/types";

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
  const campusPortalUrl = useMainPortalUrl(`/kampus/${campusSlug}`);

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
              `Mode privat aktif: daftar ruang ${admin.faculty.short_name} kini hanya tampil untuk akun @${domain}.`,
              `Private mode is on: ${admin.faculty.short_name} rooms are now visible only to verified @${domain} accounts.`
            )
          : tr(
              `Mode publik aktif: daftar ruang ${admin.faculty.short_name} kini terbuka di pencarian kampus.`,
              `Public mode is on: ${admin.faculty.short_name} rooms are now visible in campus search.`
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
      {/* Header matching sibling SELAT admin panels */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            {tr("Privasi & akses", "Privacy & access")}
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed font-normal text-selat-muted">
            {tr(
              "Atur keterlihatan daftar ruang belajar milik",
              "Control study room list visibility for"
            )}{" "}
            <strong className="font-bold text-selat-navy">
              {admin.faculty.name}
            </strong>{" "}
            {tr(
              "bagi pengunjung yang belum masuk.",
              "for visitors who haven't signed in."
            )}
          </p>
        </div>

        <a
          href={campusPortalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-semibold text-selat-link transition-colors hover:border-selat-border-strong hover:bg-[#EBF6FD]"
        >
          <span>{tr("Lihat halaman kampus", "View campus page")}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </header>

      {saveError && (
        <div
          role="alert"
          className="flex max-w-3xl items-start gap-3 rounded-2xl border border-[#F8C6CA] bg-[#FDECEC] p-4 text-sm font-medium text-[#B4232E]"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0"
            aria-hidden="true"
          />
          <div>
            <p className="font-bold">
              {tr(
                "Pengaturan privasi belum tersimpan",
                "Privacy setting wasn't saved"
              )}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed">{saveError}</p>
          </div>
        </div>
      )}

      {/* Single Compact SELAT Settings Card (3 Operational Rows) */}
      <section
        aria-labelledby="heading-mode-privasi"
        className="selat-card max-w-3xl rounded-3xl p-5 sm:p-6"
      >
        {/* Row 1: Primary Privacy Switch */}
        <div className="flex flex-col gap-4 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
              {isPrivate ? (
                <Lock className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Globe className="h-5 w-5" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0">
              <p className="text-xs font-medium text-selat-subtle">
                {tr("Akses daftar ruang", "Room list access")}
              </p>
              <h2
                id="heading-mode-privasi"
                className="mt-0.5 text-base font-bold text-selat-navy"
              >
                {tr(
                  "Wajib masuk dengan email kampus",
                  "Require campus email sign-in"
                )}
              </h2>
              <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted sm:text-[13px]">
                {isPrivate
                  ? tr(
                      `Pengunjung tanpa akun @${domain} hanya melihat bahwa ${admin.faculty.short_name} terdaftar di SELAT dan diminta masuk terlebih dahulu.`,
                      `Visitors without an @${domain} account only see that ${admin.faculty.short_name} is on SELAT and are prompted to sign in first.`
                    )
                  : tr(
                      `Daftar ruang dan status keramaian ${admin.faculty.short_name} tampil terbuka di halaman kampus tanpa perlu masuk.`,
                      `The room list and occupancy status for ${admin.faculty.short_name} appear publicly on the campus page without signing in.`
                    )}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isPrivate}
            aria-label={tr(
              "Wajib masuk dengan email kampus untuk melihat daftar ruang",
              "Require campus email sign-in to view the room list"
            )}
            disabled={isSaving}
            onClick={() => void handleTogglePrivacy(!isPrivate)}
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2.5 self-start rounded-xl px-1 transition-opacity disabled:cursor-not-allowed disabled:opacity-60 sm:self-center"
          >
            <span
              className={cn(
                "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors duration-200",
                isPrivate ? "bg-[#0C7BB8]" : "bg-[#CBD5E1]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-200",
                  isPrivate ? "translate-x-5" : "translate-x-0"
                )}
              />
            </span>
            <span className="min-w-[62px] text-left text-xs font-bold text-selat-navy">
              {isSaving
                ? tr("Menyimpan...", "Saving...")
                : isPrivate
                  ? tr("Aktif", "On")
                  : tr("Nonaktif", "Off")}
            </span>
          </button>
        </div>

        {/* Row 2: Allowed Campus Email Domain */}
        <div className="flex items-start gap-3.5 border-t border-[#DDF0FC] py-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-medium text-selat-subtle">
              {tr("Domain email diizinkan", "Allowed email domains")}
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className="rounded-full border border-[#BFE6FA] bg-white px-3 py-1 font-mono text-xs font-semibold text-selat-navy">
                @{domain}
              </span>
              <span className="rounded-full border border-[#BFE6FA] bg-white px-3 py-1 font-mono text-xs font-semibold text-selat-navy">
                *.{domain}
              </span>
            </div>
          </div>
        </div>

        {/* Row 3: Affected Rooms Scope */}
        <div className="flex items-start gap-3.5 border-t border-[#DDF0FC] pt-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-medium text-selat-subtle">
              {tr("Cakupan ruang terdampak", "Affected rooms")}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-selat-navy">
                {tr(
                  `${rooms.length} ruang di ${admin.faculty.short_name}`,
                  `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"} in ${admin.faculty.short_name}`
                )}
              </p>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                  isPrivate
                    ? "border-[#B4E1FA] bg-[#DDF3FD] text-[#0A699E]"
                    : "border-[#B8E8D4] bg-[#E3F6EE] text-[#146343]"
                )}
              >
                {isPrivate
                  ? tr(`Khusus @${domain}`, `@${domain} only`)
                  : tr("Publik", "Public")}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted">
              {tr(
                "Perubahan langsung berlaku di level database tanpa memulai ulang Edge Agent.",
                "Changes take effect immediately at the database level without restarting Edge Agent."
              )}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
