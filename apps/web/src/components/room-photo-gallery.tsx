"use client";

import React, { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  ImageOff,
  RefreshCw,
  X,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/language-context";
import { cn } from "@/lib/utils";

export function RoomPhotoGallery({
  roomName,
  photoUrls,
}: {
  roomName: string;
  photoUrls: string[];
}) {
  const { tr } = useLanguage();
  const photos = photoUrls.filter(Boolean).slice(0, 3);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});
  const [retryCounter, setRetryCounter] = useState(0);

  const safeIndex =
    photos.length > 0 ? Math.min(activeIndex, photos.length - 1) : 0;
  const activeUrl = photos[safeIndex] ?? null;

  useEffect(() => {
    if (activeIndex >= photos.length && photos.length > 0) {
      setActiveIndex(0);
    }
    if (photos.length === 0 && lightboxOpen) {
      setLightboxOpen(false);
    }
  }, [activeIndex, lightboxOpen, photos.length]);

  useEffect(() => {
    if (!lightboxOpen || photos.length <= 1) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + photos.length) % photos.length);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % photos.length);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen, photos.length]);

  function handlePrev() {
    if (photos.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + photos.length) % photos.length);
  }

  function handleNext() {
    if (photos.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % photos.length);
  }

  function handleRetry(url: string) {
    setFailedMap((prev) => {
      const next = { ...prev };
      delete next[url];
      return next;
    });
    setRetryCounter((prev) => prev + 1);
  }

  // Empty state: NO PICTURE
  if (photos.length === 0 || !activeUrl) {
    return (
      <section
        aria-label={tr("Foto ruangan", "Room photos")}
        className="selat-card flex h-full flex-col rounded-3xl p-5 sm:p-6"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-selat-navy">
            {tr("Foto ruangan", "Room photos")}
          </h2>
          <span className="rounded-full border border-[#CBD5E1] bg-[#EDF1F5] px-2.5 py-0.5 text-[11px] font-bold text-[#3D4A6A]">
            NO PICTURE
          </span>
        </div>

        <div className="flex min-h-[240px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#9BCBEB] bg-[#F2F8FD] px-6 py-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E2F4FD] text-[#0A699E]">
            <ImageOff className="h-6 w-6" aria-hidden />
          </div>
          <span className="mt-3.5 inline-flex items-center rounded-full border border-[#CBD5E1] bg-[#EDF1F5] px-3.5 py-1 text-xs font-extrabold tracking-wider text-[#3D4A6A]">
            NO PICTURE
          </span>
          <p className="mt-2 max-w-xs text-xs leading-relaxed font-medium text-selat-muted">
            {tr(
              "Admin fakultas belum menambahkan foto referensi untuk ruangan ini.",
              "The faculty admin hasn't added reference photos for this room yet."
            )}
          </p>
        </div>
      </section>
    );
  }

  const isActiveFailed = Boolean(failedMap[activeUrl]);
  const displaySrc =
    retryCounter > 0
      ? `${activeUrl}${activeUrl.includes("?") ? "&" : "?"}r=${retryCounter}`
      : activeUrl;

  return (
    <section
      aria-label={tr("Galeri foto ruangan", "Room photo gallery")}
      className="selat-card flex h-full flex-col justify-between gap-3 rounded-3xl p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-selat-navy">
          {tr("Foto ruangan", "Room photos")}
        </h2>
        <span className="rounded-full bg-[#EBF6FD] px-2.5 py-0.5 text-xs font-bold text-[#0A699E]">
          {safeIndex + 1} / {photos.length}
        </span>
      </div>

      {/* Main Photo Viewport */}
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[#DCEEFB] bg-[#EEF6FC]">
        {isActiveFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center px-4 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FDECEC] text-[#B4232E]">
              <ImageOff className="h-5 w-5" aria-hidden />
            </div>
            <p className="mt-2.5 text-xs font-semibold text-selat-navy">
              {tr("Foto gagal dimuat.", "Couldn't load this photo.")}
            </p>
            <button
              type="button"
              onClick={() => handleRetry(activeUrl)}
              className="mt-3 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-bold text-selat-navy hover:bg-[#EBF6FD]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("Muat ulang", "Reload")}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={tr(
              `Perbesar foto ${safeIndex + 1} dari ${photos.length} untuk ${roomName}`,
              `Zoom photo ${safeIndex + 1} of ${photos.length} for ${roomName}`
            )}
            className="group relative block h-full w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0C7BB8]"
          >
            <img
              src={displaySrc}
              alt={tr(
                `Foto ${roomName} (${safeIndex + 1} dari ${photos.length})`,
                `${roomName} photo (${safeIndex + 1} of ${photos.length})`
              )}
              width={800}
              height={500}
              fetchPriority="high"
              decoding="async"
              onError={() =>
                setFailedMap((prev) => ({ ...prev, [activeUrl]: true }))
              }
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />

            <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-xl border border-selat-border/90 bg-white/95 px-3 py-1.5 text-xs font-bold text-selat-navy shadow-sm">
              <Expand className="h-3.5 w-3.5 text-[#0C7BB8]" aria-hidden />
              <span>{tr("Perbesar", "Zoom")}</span>
            </span>
          </button>
        )}

        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label={tr("Foto sebelumnya", "Previous photo")}
              className="absolute top-1/2 left-2.5 z-10 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl border border-selat-border/90 bg-white/95 text-selat-navy shadow-sm transition-colors hover:bg-[#EBF6FD]"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label={tr("Foto berikutnya", "Next photo")}
              className="absolute top-1/2 right-2.5 z-10 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl border border-selat-border/90 bg-white/95 text-selat-navy shadow-sm transition-colors hover:bg-[#EBF6FD]"
            >
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </>
        )}
      </div>

      {/* Thumbnails (2-3 photos) or Reference Caption (1 photo) */}
      {photos.length > 1 ? (
        <div
          role="group"
          aria-label={tr("Pilih foto ruangan", "Select room photo")}
          className="grid grid-cols-3 gap-2.5"
        >
          {photos.map((url, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={`${url}-${idx}`}
                type="button"
                aria-pressed={isActive}
                aria-label={tr(
                  `Tampilkan foto ${idx + 1} dari ${photos.length}`,
                  `Show photo ${idx + 1} of ${photos.length}`
                )}
                onClick={() => setActiveIndex(idx)}
                className={cn(
                  "relative aspect-[16/9] min-h-[44px] w-full cursor-pointer overflow-hidden rounded-xl border-2 bg-[#EEF6FC] transition-all",
                  isActive
                    ? "border-[#0C7BB8] ring-2 ring-[#0C7BB8]/25"
                    : "border-transparent opacity-75 hover:opacity-100"
                )}
              >
                <img
                  src={url}
                  alt=""
                  aria-hidden="true"
                  width={240}
                  height={150}
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-xs font-medium text-selat-muted">
          {tr(
            "Foto referensi dari pengelola fakultas. Klik foto untuk memperbesar.",
            "Reference photo from the faculty operator. Click the photo to zoom."
          )}
        </p>
      )}

      {/* Lightbox Zoom Dialog (Unified SELAT Light Surface) */}
      <Dialog.Root open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/45 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-1.5rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col gap-3.5 rounded-3xl border border-selat-border bg-white p-4 text-selat-navy shadow-xl focus:outline-none sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Dialog.Title className="truncate text-base font-extrabold text-selat-navy sm:text-lg">
                  {roomName}
                </Dialog.Title>
                <Dialog.Description className="text-xs font-semibold text-selat-muted">
                  {tr(
                    `Foto ${safeIndex + 1} dari ${photos.length}`,
                    `Photo ${safeIndex + 1} of ${photos.length}`
                  )}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={tr("Tutup tampilan perbesar foto", "Close zoomed photo")}
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-[#F7FBFE] text-selat-navy transition-colors hover:bg-[#EBF6FD]"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </Dialog.Close>
            </div>

            <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-[#DCEEFB] bg-[#F2F8FD] p-2 sm:p-3">
              <img
                src={displaySrc}
                alt={tr(
                  `Foto ukuran penuh ${roomName} (${safeIndex + 1} dari ${photos.length})`,
                  `Full-size photo of ${roomName} (${safeIndex + 1} of ${photos.length})`
                )}
                width={1600}
                height={1000}
                decoding="async"
                className="max-h-[70vh] w-auto max-w-full rounded-xl object-contain"
              />

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label={tr("Foto sebelumnya", "Previous photo")}
                    className="absolute top-1/2 left-3 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white/95 text-selat-navy shadow-sm transition-colors hover:bg-[#EBF6FD]"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label={tr("Foto berikutnya", "Next photo")}
                    className="absolute top-1/2 right-3 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white/95 text-selat-navy shadow-sm transition-colors hover:bg-[#EBF6FD]"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden />
                  </button>
                </>
              )}
            </div>

            {photos.length > 1 && (
              <div className="flex items-center justify-center gap-2.5">
                {photos.map((url, idx) => {
                  const isActive = idx === safeIndex;
                  return (
                    <button
                      key={`lb-${url}-${idx}`}
                      type="button"
                      aria-pressed={isActive}
                      aria-label={tr(
                        `Lihat foto ${idx + 1}`,
                        `View photo ${idx + 1}`
                      )}
                      onClick={() => setActiveIndex(idx)}
                      className={cn(
                        "h-14 w-22 cursor-pointer overflow-hidden rounded-xl border-2 bg-[#EEF6FC] transition-all",
                        isActive
                          ? "border-[#0C7BB8] opacity-100 ring-2 ring-[#0C7BB8]/25"
                          : "border-selat-border/70 opacity-70 hover:opacity-100"
                      )}
                    >
                      <img
                        src={url}
                        alt=""
                        aria-hidden="true"
                        width={160}
                        height={100}
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
