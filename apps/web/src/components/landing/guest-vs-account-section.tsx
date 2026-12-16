"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUp, Check } from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { useLanguage } from "@/lib/i18n/language-context";

const GUEST_CAPABILITIES = [
  {
    id: "Cari kampus yang terdaftar di SELAT",
    en: "Search campuses registered on SELAT",
  },
  {
    id: "Lihat daftar dan kepadatan ruang belajar publik",
    en: "See public study spaces and how busy they are",
  },
  {
    id: "Saring ruang berdasarkan fakultas, status, dan fasilitas",
    en: "Filter rooms by faculty, status, and facilities",
  },
  {
    id: "Buka detail jam operasional, kapasitas, dan aturan masuk",
    en: "Check opening hours, capacity, and entry rules",
  },
] as const;

const ACCOUNT_CAPABILITIES = [
  { id: "Seluruh akses pada mode tamu", en: "Everything in guest mode" },
  {
    id: "Buka daftar ruang fakultas mode privat sesuai domain kampusmu",
    en: "Unlock private faculty rooms on your campus domain",
  },
  {
    id: "Simpan ruang favorit dan sinkronkan di semua perangkat",
    en: "Save favorite rooms and sync them across devices",
  },
  {
    id: "Bandingkan sampai 3 ruang belajar secara berdampingan",
    en: "Compare up to 3 study spaces side by side",
  },
  {
    id: "Laporkan kondisi ruang langsung ke operator fakultas",
    en: "Report room issues straight to faculty operators",
  },
] as const;

export function GuestVsAccountSection() {
  const { language, tr } = useLanguage();

  function handleJumpToSearch() {
    if (typeof window === "undefined") return;
    const input = document.getElementById(
      "hero-campus-search"
    ) as HTMLInputElement | null;

    const startY = window.scrollY;
    const distance = -startY;
    const durationMs = 560;
    const startTime = performance.now();

    const stepScroll = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      window.scrollTo({
        top: startY + distance * eased,
        behavior: "instant" as ScrollBehavior,
      });

      if (progress < 1) {
        window.requestAnimationFrame(stepScroll);
      } else if (input) {
        input.focus({ preventScroll: true });
      }
    };

    if (Math.abs(distance) < 4) {
      input?.focus({ preventScroll: true });
      return;
    }

    window.requestAnimationFrame(stepScroll);
  }

  return (
    <section
      id="tamu-atau-akun"
      aria-labelledby="heading-tamu-atau-akun"
      className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-24 lg:py-28"
    >
      <div className="border-t border-[#D3E7F7] pt-14 sm:pt-18">
        {/* Section Heading */}
        <ScrollReveal className="max-w-2xl">
          <h2
            id="heading-tamu-atau-akun"
            className="text-[28px] leading-[1.16] font-semibold tracking-[-0.03em] text-selat-navy sm:text-4xl lg:text-[42px]"
          >
            {tr("Bebas cek dulu.", "Look around first.")}{" "}
            <span className="text-[#0A699E]">
              {tr(
                "Makin lengkap dengan akun kampus.",
                "Get more with a campus account."
              )}
            </span>
          </h2>
          <p className="mt-3 text-[15px] leading-[1.68] font-medium text-selat-muted sm:text-base">
            {tr(
              "Kamu tidak wajib membuat akun untuk mulai mencari ruang publik. Tetapi dengan akun email kampus terverifikasi, semua fitur personal dan ruang khusus sivitas langsung terbuka.",
              "You don't need an account to start browsing public rooms. But with a verified campus email account, every personal feature and members-only room opens up right away."
            )}
          </p>
        </ScrollReveal>

        {/* Asymmetric Split: Open Guest Column vs Elevated Campus Account Card */}
        <div className="mt-12 grid grid-cols-1 items-start gap-10 lg:mt-14 lg:grid-cols-12 lg:gap-12">
          {/* Left: Guest Mode (Open on Canvas, No Box) */}
          <ScrollReveal className="flex flex-col justify-between lg:col-span-5 lg:pt-4">
            <div>
              <p className="text-xs font-bold text-selat-subtle">
                {tr("Tanpa perlu akun", "No account needed")}
              </p>
              <h3 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-selat-navy">
                {tr("Cuma mau lihat dulu?", "Just looking for now?")}
              </h3>
              <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
                {tr(
                  "Langsung cek ruang belajar publik di kampusmu dari browser tanpa hambatan login.",
                  "Check public study spaces on your campus right in your browser, no sign-in required."
                )}
              </p>

              <ul className="mt-7 divide-y divide-[#DCEBF7] border-y border-[#DCEBF7]">
                {GUEST_CAPABILITIES.map((item) => (
                  <li
                    key={item.id}
                    className="py-3.5 text-sm leading-relaxed font-medium text-selat-navy"
                  >
                    {item[language]}
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-7">
              <button
                type="button"
                onClick={handleJumpToSearch}
                className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy transition-colors hover:border-selat-border-strong hover:bg-[#EBF6FD] active:scale-[0.98]"
              >
                <span>{tr("Cari ruang sekarang", "Find a room now")}</span>
                <ArrowUp className="h-4 w-4 text-[#0A699E]" aria-hidden="true" />
              </button>
            </div>
          </ScrollReveal>

          {/* Right: Campus Account (Elevated Crisp White SELAT Card) */}
          <ScrollReveal delayMs={90} className="lg:col-span-7">
            <div className="rounded-[28px] border border-[#BFE3FA] bg-white p-6 shadow-[0_18px_44px_-20px_rgba(12,123,184,0.18)] sm:p-9">
              <div
                className="h-[3px] w-12 rounded-full bg-[#0C7BB8]"
                aria-hidden="true"
              />
              <p className="mt-4 text-xs font-bold text-[#0A699E]">
                {tr(
                  "Gratis dengan email resmi .ac.id",
                  "Free with an official .ac.id email"
                )}
              </p>
              <h3 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-selat-navy sm:text-[26px]">
                {tr(
                  "Biar makin pas untuk keseharianmu.",
                  "Made to fit your everyday routine."
                )}
              </h3>
              <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted sm:text-[15px]">
                {tr(
                  "Verifikasi sekali lewat OTP email kampus agar pengalaman mencari ruang lebih cepat, tersimpan, dan membuka unit khusus sivitas.",
                  "Verify once with a campus email OTP to make finding rooms faster, keep your picks saved, and unlock members-only units."
                )}
              </p>

              <ul className="mt-6 space-y-3 border-t border-[#E8F2FA] pt-6">
                {ACCOUNT_CAPABILITIES.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start gap-3 text-sm leading-relaxed font-semibold text-selat-navy sm:text-[15px]"
                  >
                    <Check
                      className="mt-1 h-4 w-4 shrink-0 text-[#0C7BB8]"
                      aria-hidden="true"
                    />
                    <span>{item[language]}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/masuk?tab=daftar"
                  className="selat-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-transform active:scale-[0.98]"
                >
                  <span>{tr("Daftar akun kampus", "Create a campus account")}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/masuk?tab=masuk"
                  className="inline-flex min-h-[46px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-selat-link transition-colors hover:bg-[#EBF6FD] hover:text-selat-action-hover"
                >
                  {tr("Sudah punya akun? Masuk", "Already have an account? Sign in")}
                </Link>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
