/**
 * Konfigurasi bahasa SELAT (Indonesia / English).
 *
 * File ini aman dipakai di Server Component maupun Client Component
 * karena tidak memakai hook React atau API khusus browser.
 */

export type Language = "id" | "en";

export const LANGUAGES: readonly Language[] = ["id", "en"] as const;

export const DEFAULT_LANGUAGE: Language = "id";

/** Nama cookie penyimpan pilihan bahasa (dibaca server & client). */
export const LANGUAGE_COOKIE = "selat-lang";

/** Masa berlaku cookie bahasa: 1 tahun. */
export const LANGUAGE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Tag locale untuk Intl.DateTimeFormat / Intl.NumberFormat. */
export const LOCALE_TAG: Record<Language, string> = {
  id: "id-ID",
  en: "en-US",
};

export function normalizeLanguage(value: unknown): Language {
  return value === "en" ? "en" : "id";
}

/** Pilih teks sesuai bahasa aktif. */
export function pick<T>(language: Language, id: T, en: T): T {
  return language === "en" ? en : id;
}

/**
 * Membaca bahasa aktif langsung dari cookie browser.
 * Dipakai oleh fungsi non-React (mis. pesan error di lib/api.ts).
 * Di server selalu mengembalikan bahasa default.
 */
export function getClientLanguage(): Language {
  if (typeof document === "undefined") return DEFAULT_LANGUAGE;
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${LANGUAGE_COOKIE}=([^;]+)`)
  );
  return normalizeLanguage(match?.[1]);
}

/** Versi `pick` untuk kode non-React di sisi browser. */
export function trClient(id: string, en: string): string {
  return getClientLanguage() === "en" ? en : id;
}
