"use client";

import React, { useId, useRef, useState } from "react";
import { ImagePlus, Star, Trash2, UploadCloud } from "lucide-react";
import { useLanguage } from "@/lib/i18n/language-context";
import {
  MAX_ROOM_PHOTOS,
  type RoomPhotoDraftItem,
  validateRoomPhotoFile,
} from "@/lib/room-photos";
import { cn } from "@/lib/utils";

export function RoomPhotoUploader({
  items,
  canUploadPhotos,
  disabled = false,
  onAddFiles,
  onRemoveItem,
  onMakePrimary,
}: {
  items: RoomPhotoDraftItem[];
  canUploadPhotos: boolean;
  disabled?: boolean;
  onAddFiles: (files: File[]) => void;
  onRemoveItem: (item: RoomPhotoDraftItem) => void;
  onMakePrimary: (itemId: string) => void;
}) {
  const { tr } = useLanguage();
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const remainingSlots = Math.max(0, MAX_ROOM_PHOTOS - items.length);
  const isInteractive = canUploadPhotos && !disabled && remainingSlots > 0;

  function processFileList(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setPhotoError(null);

    if (!canUploadPhotos) {
      setPhotoError(
        tr(
          "Unggah foto membutuhkan login akun Operator Supabase aktif.",
          "Uploading photos requires an active Supabase Operator sign-in."
        )
      );
      return;
    }

    const incoming = Array.from(fileList);
    const validFiles: File[] = [];
    const errors: string[] = [];

    for (const file of incoming) {
      const err = validateRoomPhotoFile(file);
      if (err) {
        errors.push(err);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length > remainingSlots) {
      errors.push(
        tr(
          `Maksimal ${MAX_ROOM_PHOTOS} foto per ruangan. Hanya ${remainingSlots} foto tambahan yang diambil.`,
          `Maximum ${MAX_ROOM_PHOTOS} photos per room. Only ${remainingSlots} additional photo(s) were added.`
        )
      );
    }

    const accepted = validFiles.slice(0, remainingSlots);
    if (accepted.length > 0) {
      onAddFiles(accepted);
    }

    if (errors.length > 0) {
      setPhotoError(errors[0]);
    }
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    processFileList(e.target.files);
    e.target.value = "";
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (isInteractive && !isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (!isInteractive) return;
    processFileList(e.dataTransfer.files);
  }

  return (
    <div className="space-y-3 border-t border-[#EBF3FA] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[13px] font-semibold text-selat-navy">
            {tr("Foto ruangan (opsional)", "Room photos (optional)")}
          </p>
          <p className="mt-0.5 text-xs font-medium text-selat-muted">
            {tr(
              "Foto referensi statis untuk halaman detail mahasiswa (bukan tangkapan CCTV Edge Agent). Format JPG, PNG, atau WebP, maks. 5 MB per file dan dikompresi otomatis.",
              "Static reference photos for the student room detail page (not CCTV Edge Agent frames). JPG, PNG, or WebP, max 5 MB per file, compressed automatically."
            )}
          </p>
        </div>

        <span className="shrink-0 rounded-full border border-[#BFE6FA] bg-[#F1F8FD] px-2.5 py-1 text-xs font-bold text-selat-navy">
          {items.length} / {MAX_ROOM_PHOTOS} {tr("foto", "photos")}
        </span>
      </div>

      {!canUploadPhotos && (
        <div
          role="status"
          className="rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-3.5 py-2.5 text-xs font-semibold text-[#7A4E00]"
        >
          {tr(
            "Unggah foto ke penyimpanan cloud aktif saat masuk dengan akun Operator Supabase (bukan Mode Pratinjau Lokal).",
            "Cloud photo upload is available when signed in with a real Supabase Operator account (not Local Preview Mode)."
          )}
        </div>
      )}

      {/* Photo Grid (up to 3 slots) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {items.map((item, idx) => {
          const src = item.kind === "existing" ? item.url : item.previewUrl;
          const isCover = idx === 0;
          return (
            <div
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-selat-border bg-[#F7FBFE]"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#E7F3FC]">
                <img
                  src={src}
                  alt={tr(
                    `Pratinjau foto ruangan ${idx + 1}`,
                    `Room photo preview ${idx + 1}`
                  )}
                  width={400}
                  height={250}
                  decoding="async"
                  className="h-full w-full object-cover"
                />
                {isCover && (
                  <span className="absolute top-2 left-2 rounded-full bg-[#1E2B4F]/85 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {tr("Foto utama", "Cover")}
                  </span>
                )}
                {item.kind === "staged" && (
                  <span className="absolute right-2 bottom-2 rounded-full bg-[#0C7BB8] px-2 py-0.5 text-[10px] font-bold text-white">
                    {tr("Baru", "New")}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-1.5 p-2">
                {!isCover ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onMakePrimary(item.id)}
                    className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-selat-border bg-white px-2.5 text-xs font-semibold text-selat-navy transition-colors hover:bg-[#EBF6FD] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Star className="h-3.5 w-3.5 text-[#0C7BB8]" aria-hidden />
                    <span>{tr("Utama", "Set cover")}</span>
                  </button>
                ) : (
                  <span className="px-2 text-xs font-semibold text-selat-muted">
                    {tr("Urutan 1", "Position 1")}
                  </span>
                )}

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemoveItem(item)}
                  aria-label={tr(
                    `Hapus foto ruangan ${idx + 1}`,
                    `Remove room photo ${idx + 1}`
                  )}
                  title={tr("Hapus foto", "Remove photo")}
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-transparent text-selat-muted transition-colors hover:bg-[#FDECEC] hover:text-[#B4232E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
          );
        })}

        {remainingSlots > 0 && (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              "flex min-h-[160px] flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 text-center transition-colors",
              isInteractive
                ? isDragging
                  ? "border-[#0C7BB8] bg-[#E2F4FD]"
                  : "border-[#9BCBEB] bg-[#F7FBFE] hover:border-[#0C7BB8] hover:bg-[#EEF7FD]"
                : "border-[#CBD5E1] bg-[#F3F6FA] opacity-70"
            )}
          >
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple={remainingSlots > 1}
              disabled={!isInteractive}
              onChange={handleInputChange}
              className="sr-only"
            />
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDF3FD] text-[#0A699E]">
              {isDragging ? (
                <UploadCloud className="h-5 w-5" aria-hidden />
              ) : (
                <ImagePlus className="h-5 w-5" aria-hidden />
              )}
            </div>
            <button
              type="button"
              disabled={!isInteractive}
              onClick={() => fileInputRef.current?.click()}
              className="mt-2.5 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-[#0C7BB8] bg-white px-3.5 py-2 text-xs font-bold text-[#0A699E] transition-colors hover:bg-[#EBF6FD] disabled:cursor-not-allowed disabled:border-selat-border disabled:text-selat-subtle"
            >
              {tr(
                `Tambah foto (${remainingSlots} tersisa)`,
                `Add photo (${remainingSlots} left)`
              )}
            </button>
            <p className="mt-1.5 text-[11px] font-medium text-selat-muted">
              {tr("Atau tarik gambar ke area ini", "Or drag and drop here")}
            </p>
          </div>
        )}
      </div>

      {photoError && (
        <div
          role="alert"
          className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
        >
          {photoError}
        </div>
      )}
    </div>
  );
}
