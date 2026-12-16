"use client";

import React from "react";
import { LANGUAGES, type Language } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-context";
import { cn } from "@/lib/utils";

const SHORT_LABEL: Record<Language, string> = { id: "ID", en: "EN" };
const FULL_LABEL: Record<Language, string> = {
  id: "Bahasa Indonesia",
  en: "English",
};

/**
 * Tombol ganti bahasa (ID | EN). Pilihan disimpan di cookie `selat-lang`
 * sehingga tetap berlaku setelah halaman dimuat ulang.
 */
export function LanguageSwitcher({
  className,
}: {
  className?: string;
  showIcon?: boolean;
}) {
  const { language, setLanguage, tr } = useLanguage();

  return (
    <div
      role="group"
      aria-label={tr("Pilih bahasa", "Choose language")}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-selat-border bg-white p-[3px]",
        className
      )}
    >
      {LANGUAGES.map((code) => {
        const active = code === language;
        return (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={active}
            aria-label={FULL_LABEL[code]}
            title={FULL_LABEL[code]}
            onClick={() => {
              if (!active) setLanguage(code);
            }}
            className={cn(
              "inline-flex min-h-[30px] min-w-[38px] flex-1 cursor-pointer items-center justify-center rounded-full px-2.5 text-xs font-bold tracking-wide transition-colors",
              active
                ? "bg-[#DDF3FD] text-[#0A699E]"
                : "text-selat-muted hover:text-selat-navy"
            )}
          >
            {SHORT_LABEL[code]}
          </button>
        );
      })}
    </div>
  );
}
