"use client";

import React from "react";
import { Languages } from "lucide-react";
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
  showIcon = true,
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
        "inline-flex min-h-[36px] items-center gap-0.5 rounded-xl border border-selat-border bg-[#F7FBFE] p-0.5",
        className
      )}
    >
      {showIcon && (
        <Languages
          className="mx-1 hidden h-3.5 w-3.5 text-selat-muted sm:block"
          aria-hidden="true"
        />
      )}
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
              "inline-flex min-h-[32px] min-w-[34px] cursor-pointer items-center justify-center rounded-[10px] px-2 text-[11px] font-bold tracking-wide transition-colors",
              active
                ? "bg-white text-[#0A699E] shadow-2xs"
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
