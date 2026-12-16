import React from "react";
import Image from "next/image";
import Link from "next/link";
import { pick } from "@/lib/i18n/config";
import { getServerLanguage } from "@/lib/i18n/server";

const PRODUCT_LINKS = [
  { label: { id: "Cari kampus", en: "Find a campus" }, href: "/#cari-kampus" },
  { label: { id: "Fitur", en: "Features" }, href: "/#fitur-selat" },
  {
    label: { id: "Privasi & ROI", en: "Privacy & ROI" },
    href: "/#privasi-teknologi",
  },
  { label: { id: "Cara kerja", en: "How it works" }, href: "/#cara-pakai" },
] as const;

const ACCOUNT_LINKS = [
  {
    label: { id: "Mode tamu vs akun", en: "Guest vs. account" },
    href: "/#tamu-atau-akun",
  },
  { label: { id: "Masuk", en: "Sign in" }, href: "/masuk?tab=masuk" },
  {
    label: { id: "Daftar akun kampus", en: "Create a campus account" },
    href: "/masuk?tab=daftar",
  },
] as const;

export async function LandingFooter() {
  const year = new Date().getFullYear();
  const language = await getServerLanguage();
  const tr = (id: string, en: string) => pick(language, id, en);

  return (
    <footer className="bg-transparent">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        <div className="border-t border-[#D3E7F7] py-12 sm:py-14">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:gap-8">
            {/* Brand Column */}
            <div className="md:col-span-6 lg:col-span-6">
              <Link
                href="/#cari-kampus"
                className="inline-flex items-center gap-2.5 focus-visible:outline-none"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF6FD]">
                  <Image
                    src="/brand/selat-logo-mark.svg"
                    alt={tr("Logo SELAT", "SELAT logo")}
                    width={24}
                    height={15}
                  />
                </span>
                <span className="text-base font-extrabold tracking-tight text-selat-navy">
                  SELAT
                </span>
              </Link>
              <p className="mt-3.5 max-w-sm text-sm leading-[1.68] font-medium text-selat-muted">
                {tr(
                  "Pantau kepadatan ruang belajar di kampus sebelum berangkat, dengan pengolahan lokal tanpa pengenalan wajah.",
                  "Check how busy campus study spaces are before you head out, powered by on-site processing with no facial recognition."
                )}
              </p>
            </div>

            {/* Navigation Columns */}
            <div className="grid grid-cols-2 gap-8 md:col-span-6 lg:col-span-6 lg:justify-items-end">
              <nav aria-label={tr("Navigasi produk SELAT", "SELAT product navigation")} className="min-w-[140px]">
                <p className="text-xs font-bold tracking-[0.04em] text-selat-navy uppercase">
                  {tr("Produk", "Product")}
                </p>
                <ul className="mt-3 flex flex-col">
                  {PRODUCT_LINKS.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="inline-flex min-h-[44px] items-center text-sm font-medium text-selat-muted transition-colors hover:text-[#0A699E] sm:min-h-[36px]"
                      >
                        {item.label[language]}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label={tr("Navigasi akun SELAT", "SELAT account navigation")} className="min-w-[150px]">
                <p className="text-xs font-bold tracking-[0.04em] text-selat-navy uppercase">
                  {tr("Akun", "Account")}
                </p>
                <ul className="mt-3 flex flex-col">
                  {ACCOUNT_LINKS.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="inline-flex min-h-[44px] items-center text-sm font-medium text-selat-muted transition-colors hover:text-[#0A699E] sm:min-h-[36px]"
                      >
                        {item.label[language]}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </div>

          {/* Bottom Legal & Privacy Bar */}
          <div className="mt-10 flex flex-col gap-2 border-t border-[#D3E7F7]/80 pt-6 text-xs font-medium text-selat-subtle sm:flex-row sm:items-center sm:justify-between">
            <p>
              &copy; {year} SELAT.{" "}
              {tr("Semua hak cipta dilindungi.", "All rights reserved.")}
            </p>
            <p>
              {tr(
                "Pengolahan lokal di jaringan kampus · Tanpa pengenalan wajah",
                "Processed locally on the campus network · No facial recognition"
              )}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
