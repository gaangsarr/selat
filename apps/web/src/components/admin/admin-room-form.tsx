"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, FileEdit, Globe, Save } from "lucide-react";
import { PublicationBadge } from "@/components/admin/publication-badge";
import { RoomPhotoUploader } from "@/components/admin/room-photo-uploader";
import { cn } from "@/lib/utils";
import type {
  AdminEditablePublicationStatus,
  AdminRoomUpsertInput,
  Room,
} from "@/lib/types";
import type {
  RoomPhotoDraftItem,
  RoomPhotoSaveSubmission,
} from "@/lib/room-photos";
import { useLanguage } from "@/lib/i18n/language-context";
import { facilityLabel, roleLabel } from "@/lib/i18n/labels";

const FACILITY_OPTIONS = [
  "Wi-Fi",
  "Stopkontak",
  "AC",
  "Meja Diskusi",
  "Area Tenang",
  "Papan Tulis",
  "Monitor Eksternal",
  "Loker",
];

const ROLE_OPTIONS = [
  "Mahasiswa UI",
  "Mahasiswa Fasilkom",
  "Dosen & Tendik",
  "Tamu Terdaftar",
];

export function AdminRoomForm({
  facultyShortName,
  initialRoom,
  canUploadPhotos = true,
  onSave,
  onCancel,
}: {
  facultyShortName: string;
  initialRoom?: Room | null;
  canUploadPhotos?: boolean;
  onSave: (
    input: AdminRoomUpsertInput,
    photos: RoomPhotoSaveSubmission
  ) => Promise<void>;
  onCancel: () => void;
}) {
  const { language, tr } = useLanguage();
  const isEditing = Boolean(initialRoom);

  const [name, setName] = useState<string>(initialRoom?.name ?? "");
  const [building, setBuilding] = useState<string>(
    initialRoom?.building_location ?? ""
  );
  const [floor, setFloor] = useState<string>("");
  const [capacityStr, setCapacityStr] = useState<string>(
    initialRoom ? String(initialRoom.capacity) : ""
  );

  const [monFriOpen, setMonFriOpen] = useState<boolean>(
    Boolean(initialRoom ? initialRoom.opening_hours?.mon_fri : true)
  );
  const [monFriStart, setMonFriStart] = useState<string>(
    initialRoom?.opening_hours?.mon_fri?.open ?? "07:30"
  );
  const [monFriEnd, setMonFriEnd] = useState<string>(
    initialRoom?.opening_hours?.mon_fri?.close ?? "21:00"
  );

  const [satOpen, setSatOpen] = useState<boolean>(
    Boolean(initialRoom ? initialRoom.opening_hours?.sat : true)
  );
  const [satStart, setSatStart] = useState<string>(
    initialRoom?.opening_hours?.sat?.open ?? "08:00"
  );
  const [satEnd, setSatEnd] = useState<string>(
    initialRoom?.opening_hours?.sat?.close ?? "16:00"
  );

  const [sunOpen, setSunOpen] = useState<boolean>(
    Boolean(initialRoom?.opening_hours?.sun)
  );
  const [sunStart, setSunStart] = useState<string>(
    initialRoom?.opening_hours?.sun?.open ?? "09:00"
  );
  const [sunEnd, setSunEnd] = useState<string>(
    initialRoom?.opening_hours?.sun?.close ?? "16:00"
  );

  const [allowedRoles, setAllowedRoles] = useState<string[]>(
    initialRoom?.allowed_roles?.length
      ? initialRoom.allowed_roles
      : ["Mahasiswa UI"]
  );
  const [accessMethod, setAccessMethod] = useState<string>(
    initialRoom?.access_method ?? "Tap KTM di gerbang pintu masuk"
  );
  const [accessNote, setAccessNote] = useState<string>(
    initialRoom?.access_note ??
      "Lupa KTM? Tunjukkan akun kampus di aplikasi ke petugas."
  );
  const [facilities, setFacilities] = useState<string[]>(
    initialRoom?.facilities?.length
      ? initialRoom.facilities
      : ["Wi-Fi", "Stopkontak", "AC"]
  );
  const [isTempClosed, setIsTempClosed] = useState<boolean>(
    Boolean(initialRoom?.is_temporarily_closed)
  );
  const initialIsConfigured = initialRoom?.publication_status === "configured";
  const [pubChoice, setPubChoice] = useState<
    AdminEditablePublicationStatus | "keep_configured"
  >(() => {
    if (!initialRoom) return "draft";
    if (initialRoom.publication_status === "configured") return "keep_configured";
    return initialRoom.publication_status;
  });
  const [photoItems, setPhotoItems] = useState<RoomPhotoDraftItem[]>(() =>
    (initialRoom?.photo_urls ?? []).slice(0, 3).map((url, idx) => ({
      id: `existing-${idx}-${url}`,
      kind: "existing" as const,
      url,
    }))
  );
  const [removedExistingUrls, setRemovedExistingUrls] = useState<string[]>([]);
  const stagedPreviewUrlsRef = useRef<Set<string>>(new Set());

  const [capacityError, setCapacityError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    const tracked = stagedPreviewUrlsRef.current;
    return () => {
      for (const previewUrl of tracked) {
        URL.revokeObjectURL(previewUrl);
      }
      tracked.clear();
    };
  }, []);

  function handleAddPhotoFiles(files: File[]) {
    const nextItems: RoomPhotoDraftItem[] = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      stagedPreviewUrlsRef.current.add(previewUrl);
      return {
        id: `staged-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: "staged",
        file,
        previewUrl,
      };
    });
    setPhotoItems((prev) => [...prev, ...nextItems].slice(0, 3));
  }

  function handleRemovePhotoItem(target: RoomPhotoDraftItem) {
    setPhotoItems((prev) => prev.filter((item) => item.id !== target.id));
    if (target.kind === "existing") {
      setRemovedExistingUrls((prev) =>
        prev.includes(target.url) ? prev : [...prev, target.url]
      );
    } else {
      URL.revokeObjectURL(target.previewUrl);
      stagedPreviewUrlsRef.current.delete(target.previewUrl);
    }
  }

  function handleMakePhotoPrimary(itemId: string) {
    setPhotoItems((prev) => {
      const target = prev.find((item) => item.id === itemId);
      if (!target) return prev;
      return [target, ...prev.filter((item) => item.id !== itemId)];
    });
  }

  function toggleChip(
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    value: string,
    requireAtLeastOne = false
  ) {
    if (list.includes(value)) {
      if (requireAtLeastOne && list.length <= 1) return;
      setList(list.filter((item) => item !== value));
    } else {
      setList([...list, value]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCapacityError(null);
    setGeneralError(null);

    if (name.trim().length < 2) {
      setGeneralError(
        tr(
          "Nama ruang wajib diisi minimal 2 karakter.",
          "Room name must be at least 2 characters."
        )
      );
      return;
    }

    if (building.trim().length < 2) {
      setGeneralError(
        tr(
          "Nama gedung atau lokasi ruang wajib diisi.",
          "Please enter the building or room location."
        )
      );
      return;
    }

    const parsedCap = Number(capacityStr);
    if (
      !capacityStr.trim() ||
      !Number.isInteger(parsedCap) ||
      parsedCap < 1 ||
      parsedCap > 2000
    ) {
      setCapacityError(
        tr(
          "Masukkan angka kapasitas bulat antara 1 sampai 2.000 orang.",
          "Enter a whole number between 1 and 2,000 people."
        )
      );
      return;
    }

    const combinedLocation =
      !isEditing && floor.trim()
        ? `${building.trim()} ${floor.trim()}`
        : building.trim();

    const payload: AdminRoomUpsertInput = {
      name: name.trim(),
      building_location: combinedLocation,
      capacity: parsedCap,
      opening_hours: {
        mon_fri: monFriOpen ? { open: monFriStart, close: monFriEnd } : null,
        sat: satOpen ? { open: satStart, close: satEnd } : null,
        sun: sunOpen ? { open: sunStart, close: sunEnd } : null,
      },
      is_temporarily_closed: isTempClosed,
      allowed_roles: allowedRoles,
      access_method: accessMethod.trim() || "Tap KTM di pintu masuk",
      access_note: accessNote.trim() || null,
      facilities,
      ...(pubChoice !== "keep_configured"
        ? { publication_status: pubChoice }
        : {}),
    };

    setIsSaving(true);
    try {
      await onSave(payload, {
        orderedItems: photoItems,
        removedExistingUrls,
      });
    } catch (err) {
      setGeneralError(
        err instanceof Error
          ? err.message
          : tr("Gagal menyimpan data ruang.", "Couldn't save the room.")
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {!isEditing && (
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            {tr("Tambah ruang belajar", "Add a study space")}
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed font-normal text-selat-muted">
            {tr(
              `Daftarkan ruang belajar di ${facultyShortName}. Setelah disimpan, ruang siap dipilih langsung dari aplikasi Selat Edge Agent.`,
              `Register a study space at ${facultyShortName}. Once saved, it can be selected right away in the Selat Edge Agent app.`
            )}
          </p>
        </div>
      )}

      <div
        className={cn(
          "grid items-start gap-6",
          !isEditing && "xl:grid-cols-[1fr_340px]"
        )}
      >
        <form
          onSubmit={handleSubmit}
          noValidate
          className="selat-card space-y-5 rounded-2xl p-6 sm:p-7"
        >
          {/* Nama Ruang */}
          <div>
            <label
              htmlFor="room-name"
              className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
            >
              {tr("Nama ruang", "Room name")}
            </label>
            <input
              id="room-name"
              type="text"
              placeholder={tr(
                "Contoh: Ruang Kolaborasi Gedung Baru",
                "e.g. New Building Collaboration Room"
              )}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-[10px] border border-selat-border bg-white px-3.5 text-base font-medium text-selat-navy placeholder:text-selat-subtle/70 focus:border-selat-action"
            />
          </div>

          {/* Gedung & Lantai matching Figma A-02 (#406:3465) */}
          <div
            className={cn(
              "grid gap-4",
              !isEditing ? "sm:grid-cols-[1fr_150px]" : "grid-cols-1"
            )}
          >
            <div>
              <label
                htmlFor="room-building"
                className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
              >
                {isEditing
                  ? tr("Lokasi gedung & lantai", "Building & floor")
                  : tr("Gedung", "Building")}
              </label>
              <input
                id="room-building"
                type="text"
                placeholder={
                  isEditing
                    ? "Gedung Baru Fasilkom Lt 3"
                    : "Gedung Baru Fasilkom"
                }
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                className="min-h-[44px] w-full rounded-[10px] border border-selat-border bg-white px-3.5 text-base font-medium text-selat-navy placeholder:text-selat-subtle/70 focus:border-selat-action"
              />
            </div>

            {!isEditing && (
              <div>
                <label
                  htmlFor="room-floor"
                  className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
                >
                  {tr("Lantai", "Floor")}
                </label>
                <input
                  id="room-floor"
                  type="text"
                  placeholder={tr("Lt 3", "Floor 3")}
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  className="min-h-[44px] w-full rounded-[10px] border border-selat-border bg-white px-3.5 text-base font-medium text-selat-navy placeholder:text-selat-subtle/70 focus:border-selat-action"
                />
              </div>
            )}
          </div>

          {/* Kapasitas (with Figma A-02B validation state) */}
          <div>
            <label
              htmlFor="room-capacity"
              className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
            >
              {tr("Kapasitas (orang)", "Capacity (people)")}
            </label>
            <input
              id="room-capacity"
              type="number"
              inputMode="numeric"
              min={1}
              max={2000}
              placeholder="40"
              value={capacityStr}
              onChange={(e) => {
                setCapacityStr(e.target.value);
                if (capacityError) setCapacityError(null);
              }}
              aria-invalid={Boolean(capacityError)}
              className={cn(
                "min-h-[44px] w-full rounded-[10px] border bg-white px-3.5 text-base font-medium text-selat-navy placeholder:text-selat-subtle/70",
                capacityError
                  ? "border-[#B4232E] bg-[#FFF8F8] focus:border-[#B4232E]"
                  : "border-selat-border focus:border-selat-action"
              )}
            />
            {capacityError ? (
              <p
                role="alert"
                className="mt-1.5 text-xs font-bold text-[#B4232E]"
              >
                {capacityError}
              </p>
            ) : (
              <p className="mt-1.5 text-xs font-medium text-selat-muted">
                {tr(
                  "Jumlah orang yang bisa belajar nyaman di ruang ini. Dipakai untuk menghitung persentase dan status.",
                  "How many people can study here comfortably. Used to calculate the occupancy percentage and status."
                )}
              </p>
            )}
          </div>

          {/* Jam Buka */}
          <fieldset className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-[13px] font-semibold text-selat-navy">
                {tr("Jam buka operasional (WIB)", "Opening hours (WIB)")}
              </legend>
              <button
                type="button"
                onClick={() => {
                  setMonFriOpen(true);
                  setMonFriStart("00:00");
                  setMonFriEnd("23:59");
                  setSatOpen(true);
                  setSatStart("00:00");
                  setSatEnd("23:59");
                  setSunOpen(true);
                  setSunStart("00:00");
                  setSunEnd("23:59");
                }}
                className="cursor-pointer rounded-lg bg-[#EBF6FD] px-2.5 py-1 text-xs font-bold text-[#0A699E] hover:bg-[#DDF0FC]"
              >
                {tr(
                  "Setel buka 24 jam (00:00 - 23:59)",
                  "Set open 24 hours (00:00 - 23:59)"
                )}
              </button>
            </div>

            {/* Senin - Jumat */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7FBFE] p-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-selat-navy">
                <input
                  type="checkbox"
                  checked={monFriOpen}
                  onChange={(e) => setMonFriOpen(e.target.checked)}
                  className="h-4 w-4 accent-[#0C7BB8]"
                />
                <span>{tr("Senin - Jumat", "Monday - Friday")}</span>
              </label>
              {monFriOpen ? (
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="time"
                    aria-label={tr("Jam buka Senin sampai Jumat", "Opening time, Monday to Friday")}
                    value={monFriStart}
                    onChange={(e) => setMonFriStart(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-selat-border bg-white px-2.5"
                  />
                  <span>{tr("sampai", "to")}</span>
                  <input
                    type="time"
                    aria-label={tr("Jam tutup Senin sampai Jumat", "Closing time, Monday to Friday")}
                    value={monFriEnd}
                    onChange={(e) => setMonFriEnd(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-selat-border bg-white px-2.5"
                  />
                </div>
              ) : (
                <span className="text-xs font-semibold text-selat-subtle">
                  {tr("Tutup", "Closed")}
                </span>
              )}
            </div>

            {/* Sabtu */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7FBFE] p-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-selat-navy">
                <input
                  type="checkbox"
                  checked={satOpen}
                  onChange={(e) => setSatOpen(e.target.checked)}
                  className="h-4 w-4 accent-[#0C7BB8]"
                />
                <span>{tr("Sabtu", "Saturday")}</span>
              </label>
              {satOpen ? (
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="time"
                    aria-label={tr("Jam buka Sabtu", "Opening time, Saturday")}
                    value={satStart}
                    onChange={(e) => setSatStart(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-selat-border bg-white px-2.5"
                  />
                  <span>{tr("sampai", "to")}</span>
                  <input
                    type="time"
                    aria-label={tr("Jam tutup Sabtu", "Closing time, Saturday")}
                    value={satEnd}
                    onChange={(e) => setSatEnd(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-selat-border bg-white px-2.5"
                  />
                </div>
              ) : (
                <span className="text-xs font-semibold text-selat-subtle">
                  {tr("Tutup", "Closed")}
                </span>
              )}
            </div>

            {/* Minggu */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7FBFE] p-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-selat-navy">
                <input
                  type="checkbox"
                  checked={sunOpen}
                  onChange={(e) => setSunOpen(e.target.checked)}
                  className="h-4 w-4 accent-[#0C7BB8]"
                />
                <span>{tr("Minggu & libur nasional", "Sunday & public holidays")}</span>
              </label>
              {sunOpen ? (
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="time"
                    aria-label={tr("Jam buka Minggu", "Opening time, Sunday")}
                    value={sunStart}
                    onChange={(e) => setSunStart(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-selat-border bg-white px-2.5"
                  />
                  <span>{tr("sampai", "to")}</span>
                  <input
                    type="time"
                    aria-label={tr("Jam tutup Minggu", "Closing time, Sunday")}
                    value={sunEnd}
                    onChange={(e) => setSunEnd(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-selat-border bg-white px-2.5"
                  />
                </div>
              ) : (
                <span className="text-xs font-semibold text-selat-subtle">
                  {tr("Tutup", "Closed")}
                </span>
              )}
            </div>
          </fieldset>

          {/* Fasilitas Chips */}
          <div>
            <p className="mb-2 text-[13px] font-semibold text-selat-navy">
              {tr("Fasilitas ruang", "Facilities")}
            </p>
            <div className="flex flex-wrap gap-2">
              {FACILITY_OPTIONS.map((fac) => {
                const active = facilities.includes(fac);
                return (
                  <button
                    key={fac}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleChip(facilities, setFacilities, fac)}
                    className={cn(
                      "inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                      active
                        ? "border-[#0C7BB8] bg-[#EBF6FD] text-[#0A699E]"
                        : "border-selat-border bg-white text-selat-muted hover:bg-[#F7FBFE] hover:text-selat-navy"
                    )}
                  >
                    {active && <Check className="h-3.5 w-3.5" aria-hidden />}
                    <span>{facilityLabel(fac, language)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Akses & Kebijakan */}
          <div className="space-y-3 border-t border-[#EBF3FA] pt-4">
            <div>
              <p className="mb-2 text-[13px] font-semibold text-selat-navy">
                {tr("Siapa yang boleh masuk", "Who can enter")}
              </p>
              <div className="flex flex-wrap gap-2">
                {ROLE_OPTIONS.map((role) => {
                  const active = allowedRoles.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        toggleChip(allowedRoles, setAllowedRoles, role, true)
                      }
                      className={cn(
                        "inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                        active
                          ? "border-[#0C7BB8] bg-[#EBF6FD] text-[#0A699E]"
                          : "border-selat-border bg-white text-selat-muted hover:bg-[#F7FBFE]"
                      )}
                    >
                      {active && <Check className="h-3.5 w-3.5" aria-hidden />}
                      <span>{roleLabel(role, language)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="room-access-method"
                  className="mb-1 block text-xs font-semibold text-selat-navy"
                >
                  {tr("Cara masuk", "How to get in")}
                </label>
                <input
                  id="room-access-method"
                  type="text"
                  value={accessMethod}
                  onChange={(e) => setAccessMethod(e.target.value)}
                  className="min-h-[42px] w-full rounded-[10px] border border-selat-border bg-white px-3 text-sm font-medium text-selat-navy"
                />
              </div>
              <div>
                <label
                  htmlFor="room-access-note"
                  className="mb-1 block text-xs font-semibold text-selat-navy"
                >
                  {tr("Catatan akses (opsional)", "Access note (optional)")}
                </label>
                <input
                  id="room-access-note"
                  type="text"
                  value={accessNote}
                  onChange={(e) => setAccessNote(e.target.value)}
                  className="min-h-[42px] w-full rounded-[10px] border border-selat-border bg-white px-3 text-sm font-medium text-selat-navy"
                />
              </div>
            </div>

            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2.5 pt-1 text-xs font-bold text-selat-navy">
              <input
                type="checkbox"
                checked={isTempClosed}
                onChange={(e) => setIsTempClosed(e.target.checked)}
                className="h-4 w-4 accent-[#0C7BB8]"
              />
              <span>
                {tr(
                  "Tandai ruang ini sedang Tutup Sementara di Portal Mahasiswa",
                  "Mark this room as Temporarily Closed on the Student Portal"
                )}
              </span>
            </label>
          </div>

          {/* Status Publikasi (Hanya Draft atau Published; Configured otomatis dari Edge Agent) */}
          <fieldset className="space-y-2.5 border-t border-[#EBF3FA] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-[13px] font-semibold text-selat-navy">
                {tr("Status publikasi ruangan", "Room publication status")}
              </legend>
              {initialIsConfigured && pubChoice === "keep_configured" && (
                <PublicationBadge status="configured" size="sm" />
              )}
            </div>

            {initialIsConfigured && (
              <div className="rounded-xl border border-[#9BCBEB] bg-[#EBF6FD] px-3.5 py-2.5 text-xs leading-relaxed font-medium text-[#0A699E]">
                {tr(
                  "Status saat ini: Configured (otomatis setelah pairing kamera di Edge Agent, tidak bisa dipilih manual). Anda bisa langsung mempublikasikannya ke Published, menarik ke Draft, atau membiarkannya tetap Configured.",
                  "Current status: Configured (set automatically after camera pairing in Edge Agent, cannot be chosen manually). You can publish it as Published, revert to Draft, or leave it as Configured."
                )}
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={pubChoice === "draft"}
                onClick={() =>
                  setPubChoice((prev) =>
                    initialIsConfigured && prev === "draft"
                      ? "keep_configured"
                      : "draft"
                  )
                }
                className={cn(
                  "flex min-h-[54px] cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-colors",
                  pubChoice === "draft"
                    ? "border-[#3D4A6A] bg-[#EDF1F5] ring-2 ring-[#3D4A6A]/20"
                    : "border-selat-border bg-white hover:bg-[#F7FBFE]"
                )}
              >
                <FileEdit
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#3D4A6A]"
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-selat-navy">Draft</p>
                  <p className="mt-0.5 text-[11px] leading-snug font-medium text-selat-muted">
                    {tr(
                      "Tersembunyi dari mahasiswa. Otomatis jadi Configured setelah pairing di Edge Agent.",
                      "Hidden from students. Automatically becomes Configured after pairing in Edge Agent."
                    )}
                  </p>
                </div>
              </button>

              <button
                type="button"
                aria-pressed={pubChoice === "published"}
                onClick={() =>
                  setPubChoice((prev) =>
                    initialIsConfigured && prev === "published"
                      ? "keep_configured"
                      : "published"
                  )
                }
                className={cn(
                  "flex min-h-[54px] cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-colors",
                  pubChoice === "published"
                    ? "border-[#146343] bg-[#E3F6EE] ring-2 ring-[#146343]/20"
                    : "border-selat-border bg-white hover:bg-[#F7FBFE]"
                )}
              >
                <Globe
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#146343]"
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-selat-navy">
                    Published
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug font-medium text-selat-muted">
                    {tr(
                      "Langsung tampil di Portal Mahasiswa sesuai kebijakan privasi fakultas.",
                      "Visible immediately on the Student Portal per your faculty privacy setting."
                    )}
                  </p>
                </div>
              </button>
            </div>
          </fieldset>

          {/* Foto Ruangan (Opsional, maks 3) */}
          <RoomPhotoUploader
            items={photoItems}
            canUploadPhotos={canUploadPhotos}
            disabled={isSaving}
            onAddFiles={handleAddPhotoFiles}
            onRemoveItem={handleRemovePhotoItem}
            onMakePrimary={handleMakePhotoPrimary}
          />

          {generalError && (
            <div
              role="alert"
              className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
            >
              {generalError}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy hover:bg-selat-input"
            >
              {tr("Batal", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden />
              <span>
                {isSaving
                  ? photoItems.some((item) => item.kind === "staged")
                    ? tr("Mengunggah foto & menyimpan...", "Uploading photos & saving...")
                    : tr("Menyimpan...", "Saving...")
                  : isEditing
                    ? tr("Simpan perubahan ruang", "Save changes")
                    : tr("Simpan ruang belajar", "Save study space")}
              </span>
            </button>
          </div>
        </form>

        {/* Right Helper Column matching Figma A-02 (#406:3509) */}
        {!isEditing && (
          <aside className="selat-card space-y-3.5 rounded-2xl p-6">
            <h2 className="text-base font-bold text-selat-navy">
              {tr("Setelah disimpan", "After you save")}
            </h2>
            <ol className="space-y-3">
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DDF3FD] text-xs font-extrabold text-[#0A699E]">
                  1
                </span>
                <p className="text-[13px] leading-relaxed font-medium text-selat-muted">
                  {tr(
                    `Ruang baru masuk ke daftar ${facultyShortName} dengan status `,
                    `The new room appears in the ${facultyShortName} list with status `
                  )}
                  <strong className="font-semibold text-selat-navy">Draft</strong>
                  {tr(
                    " (belum tampil di Portal Mahasiswa).",
                    " (not shown on the Student Portal yet)."
                  )}
                </p>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DDF3FD] text-xs font-extrabold text-[#0A699E]">
                  2
                </span>
                <p className="text-[13px] leading-relaxed font-medium text-selat-muted">
                  {tr(
                    `Buka Selat Edge Agent di PC kamera, tempel Kunci API Fakultas ${facultyShortName}, lalu pasangkan ruang ini. Status otomatis berubah ke `,
                    `Open Selat Edge Agent on the camera PC, paste the ${facultyShortName} Faculty API Key, and pair this room. Its status automatically becomes `
                  )}
                  <strong className="font-semibold text-selat-navy">
                    Configured
                  </strong>
                  .
                </p>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DDF3FD] text-xs font-extrabold text-[#0A699E]">
                  3
                </span>
                <p className="text-[13px] leading-relaxed font-medium text-selat-muted">
                  {tr(
                    "Klik Publish di pop-up Edge Agent atau dari panel Admin Web agar ruang resmi tayang (Published) di Portal Mahasiswa.",
                    "Click Publish in the Edge Agent confirmation modal or from the Admin Web panel to make the room Published on the Student Portal."
                  )}
                </p>
              </li>
            </ol>
          </aside>
        )}
      </div>
    </div>
  );
}
