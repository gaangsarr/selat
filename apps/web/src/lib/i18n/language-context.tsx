"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  LANGUAGE_COOKIE,
  LANGUAGE_COOKIE_MAX_AGE,
  LOCALE_TAG,
  type Language,
} from "./config";

interface LanguageContextValue {
  language: Language;
  /** Tag locale Intl, mis. "id-ID" atau "en-US". */
  locale: string;
  setLanguage: (language: Language) => void;
  /** Pilih teks: tr("Teks Indonesia", "English text"). */
  tr: (id: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage: Language;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  const setLanguage = useCallback(
    (next: Language) => {
      document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=${LANGUAGE_COOKIE_MAX_AGE}; samesite=lax`;
      document.documentElement.lang = next;
      setLanguageState(next);
      // Segarkan Server Component (metadata, halaman server) tanpa reload penuh.
      router.refresh();
    },
    [router]
  );

  const tr = useCallback(
    (id: string, en: string) => (language === "en" ? en : id),
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ language, locale: LOCALE_TAG[language], setLanguage, tr }),
    [language, setLanguage, tr]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage harus dipakai di dalam <LanguageProvider>.");
  }
  return ctx;
}
