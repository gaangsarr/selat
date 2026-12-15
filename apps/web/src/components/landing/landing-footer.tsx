import React from "react";
import Image from "next/image";
import Link from "next/link";

const PRODUCT_LINKS = [
  { label: "Cari kampus", href: "/#cari-kampus" },
  { label: "Fitur", href: "/#fitur-selat" },
  { label: "Privasi & ROI", href: "/#privasi-teknologi" },
  { label: "Cara kerja", href: "/#cara-pakai" },
] as const;

const ACCOUNT_LINKS = [
  { label: "Mode tamu vs akun", href: "/#tamu-atau-akun" },
  { label: "Masuk", href: "/masuk?tab=masuk" },
  { label: "Daftar akun kampus", href: "/masuk?tab=daftar" },
] as const;

export function LandingFooter() {
  const year = new Date().getFullYear();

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
                    alt="Logo SELAT"
                    width={24}
                    height={15}
                  />
                </span>
                <span className="text-base font-extrabold tracking-tight text-selat-navy">
                  SELAT
                </span>
              </Link>
              <p className="mt-3.5 max-w-sm text-sm leading-[1.68] font-medium text-selat-muted">
                Pantau kepadatan ruang belajar di kampus sebelum berangkat,
                dengan pengolahan lokal tanpa pengenalan wajah.
              </p>
            </div>

            {/* Navigation Columns */}
            <div className="grid grid-cols-2 gap-8 md:col-span-6 lg:col-span-6 lg:justify-items-end">
              <nav aria-label="Navigasi produk SELAT" className="min-w-[140px]">
                <p className="text-xs font-bold tracking-[0.04em] text-selat-navy uppercase">
                  Produk
                </p>
                <ul className="mt-3 flex flex-col">
                  {PRODUCT_LINKS.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="inline-flex min-h-[44px] items-center text-sm font-medium text-selat-muted transition-colors hover:text-[#0A699E] sm:min-h-[36px]"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label="Navigasi akun SELAT" className="min-w-[150px]">
                <p className="text-xs font-bold tracking-[0.04em] text-selat-navy uppercase">
                  Akun
                </p>
                <ul className="mt-3 flex flex-col">
                  {ACCOUNT_LINKS.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="inline-flex min-h-[44px] items-center text-sm font-medium text-selat-muted transition-colors hover:text-[#0A699E] sm:min-h-[36px]"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </div>

          {/* Bottom Legal & Privacy Bar */}
          <div className="mt-10 flex flex-col gap-2 border-t border-[#D3E7F7]/80 pt-6 text-xs font-medium text-selat-subtle sm:flex-row sm:items-center sm:justify-between">
            <p>&copy; {year} SELAT. Semua hak cipta dilindungi.</p>
            <p>Pengolahan lokal di jaringan kampus · Tanpa pengenalan wajah</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
