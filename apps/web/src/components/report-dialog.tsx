"use client";

import React, { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Drawer } from "vaul";
import { Check, Flag, Send, X } from "lucide-react";
import { toast } from "sonner";
import { useSelat } from "@/context/selat-context";
import { submitRoomConditionReport } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/language-context";
import { reportCategoryLabel } from "@/lib/i18n/labels";
import {
  REPORT_CATEGORIES,
  type ReportCategory,
  type Room,
} from "@/lib/types";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(true);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    setIsDesktop(media.matches);
    function onChange(e: MediaQueryListEvent) {
      setIsDesktop(e.matches);
    }
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

function ReportFormBody({
  room,
  onSuccess,
  onClose,
}: {
  room: Room;
  onSuccess: () => void;
  onClose: () => void;
}) {
  const { session } = useSelat();
  const { language, tr } = useLanguage();
  const [category, setCategory] = useState<ReportCategory>(
    "Jumlah orang berbeda jauh"
  );
  const [note, setNote] = useState<string>("");
  const [isSending, setIsSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setIsSending(true);

    try {
      await submitRoomConditionReport({
        room_id: room.id,
        faculty_id: room.faculty_id,
        category,
        note,
        reporter_email: session.email,
        reporter_user_id: session.userId,
      });

      toast.success(
        tr(
          `Laporan terkirim ke Admin ${room.faculty_short_name}. Terima kasih atas bantuannya.`,
          `Report sent to the ${room.faculty_short_name} admin. Thanks for helping out!`
        )
      );
      onSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr(
              "Gagal mengirim laporan kondisi ruang.",
              "Couldn't send your room report."
            )
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <fieldset>
        <legend className="mb-2 block text-sm font-bold text-selat-navy">
          {tr(
            `Apa kondisi yang tidak sesuai di ${room.name}?`,
            `What's not right at ${room.name}?`
          )}
        </legend>
        <div className="space-y-2">
          {REPORT_CATEGORIES.map((item) => {
            const selected = category === item;
            return (
              <button
                key={item}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setCategory(item)}
                className={cn(
                  "flex min-h-[46px] w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors",
                  selected
                    ? "border-[#0C7BB8] bg-[#EBF6FD] text-[#0A699E]"
                    : "border-selat-border bg-[#F7FBFE] text-selat-navy hover:bg-[#F1F8FD]"
                )}
              >
                <span>{reportCategoryLabel(item, language)}</span>
                {selected && (
                  <Check className="h-4 w-4 shrink-0 text-[#0C7BB8]" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label
            htmlFor="report-note"
            className="text-sm font-bold text-selat-navy"
          >
            {tr("Catatan tambahan (opsional)", "Additional notes (optional)")}
          </label>
          <span className="text-xs font-medium text-selat-subtle">
            {note.length}/500
          </span>
        </div>
        <textarea
          id="report-note"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tr(
            "Contoh: Pintu ruang dikunci karena ada kegiatan rapat fakultas sampai pukul 15.00.",
            "e.g. The door is locked for a faculty meeting until 3:00 PM."
          )}
          className="w-full rounded-xl border border-selat-border bg-selat-input p-3 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
        >
          {errorMsg}
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white px-4 py-2.5 text-sm font-semibold text-selat-muted hover:bg-selat-input hover:text-selat-navy"
        >
          {tr("Batal", "Cancel")}
        </button>
        <button
          type="submit"
          disabled={isSending}
          className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden />
          <span>
            {isSending
              ? tr("Mengirim laporan...", "Sending report...")
              : tr("Kirim laporan", "Send report")}
          </span>
        </button>
      </div>
    </form>
  );
}

export function ReportConditionDialog({
  room,
  open,
  onOpenChange,
}: {
  room: Room;
  open: boolean;
  onOpenChange: (nextOpen: boolean) => void;
}) {
  const isDesktop = useIsDesktop();
  const { tr } = useLanguage();

  if (isDesktop) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/40 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-selat-border bg-white p-6 shadow-xl focus:outline-none">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EBF6FD] text-[#0A699E]">
                  <Flag className="h-5 w-5" aria-hidden />
                </div>
                <div>
                  <Dialog.Title className="text-lg font-extrabold text-selat-navy">
                    {tr("Laporkan kondisi ruang", "Report a room issue")}
                  </Dialog.Title>
                  <Dialog.Description className="text-xs font-medium text-selat-muted">
                    {tr(
                      `Laporan diteruskan langsung ke Admin ${room.faculty_short_name}.`,
                      `Your report goes straight to the ${room.faculty_short_name} admin.`
                    )}
                  </Dialog.Description>
                </div>
              </div>

              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={tr("Tutup dialog laporan", "Close report dialog")}
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-selat-input hover:text-selat-navy"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </Dialog.Close>
            </div>

            <ReportFormBody
              room={room}
              onSuccess={() => onOpenChange(false)}
              onClose={() => onOpenChange(false)}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  // Mobile Draggable Bottom Sheet (MB-03B via Vaul)
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-selat-navy/40 backdrop-blur-[2px]" />
        <Drawer.Content className="fixed right-0 bottom-0 left-0 z-50 mt-24 flex max-h-[90vh] flex-col rounded-t-3xl border-t border-selat-border bg-white px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] focus:outline-none">
          <div
            aria-hidden="true"
            className="mx-auto mb-4 h-1.5 w-12 shrink-0 rounded-full bg-[#CBD5E1]"
          />
          <div className="overflow-y-auto">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EBF6FD] text-[#0A699E]">
                <Flag className="h-5 w-5" aria-hidden />
              </div>
              <div>
                <Drawer.Title className="text-lg font-extrabold text-selat-navy">
                  {tr("Laporkan kondisi ruang", "Report a room issue")}
                </Drawer.Title>
                <Drawer.Description className="text-xs font-medium text-selat-muted">
                  {tr(
                    `Diteruskan ke Admin ${room.faculty_short_name}`,
                    `Sent to the ${room.faculty_short_name} admin`
                  )}
                </Drawer.Description>
              </div>
            </div>

            <ReportFormBody
              room={room}
              onSuccess={() => onOpenChange(false)}
              onClose={() => onOpenChange(false)}
            />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
