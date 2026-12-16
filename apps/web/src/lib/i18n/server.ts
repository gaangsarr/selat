import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, normalizeLanguage, type Language } from "./config";

/** Membaca pilihan bahasa pengguna dari cookie (khusus Server Component). */
export async function getServerLanguage(): Promise<Language> {
  const store = await cookies();
  return normalizeLanguage(store.get(LANGUAGE_COOKIE)?.value);
}
