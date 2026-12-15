"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUp, Check } from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";

const GUEST_CAPABILITIES = [
  "Cari kampus yang terdaftar di SELAT",
  "Lihat daftar dan kepadatan ruang belajar publik",
  "Saring ruang berdasarkan fakultas, status, dan fasilitas",
  "Buka detail jam operasional, kapasitas, dan aturan masuk",
] as const;

const ACCOUNT_CAPABILITIES = [
  "Seluruh akses pada mode tamu",
  "Buka daftar ruang fakultas mode privat sesuai domain kampusmu",
  "Simpan ruang favorit dan sinkronkan di semua perangkat",
  "Bandingkan sampai 3 ruang belajar secara berdampingan",
  "Laporkan kondisi ruang langsung ke operator fakultas",
] as const;

export function GuestVsAccountSection() {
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
            Bebas cek dulu.{" "}
            <span className="text-[#0A699E]">
              Makin lengkap dengan akun kampus.
            </span>
          </h2>
          <p className="mt-3 text-[15px] leading-[1.68] font-medium text-selat-muted sm:text-base">
            Kamu tidak wajib membuat akun untuk mulai mencari ruang publik.
            Tetapi dengan akun email kampus terverifikasi, semua fitur personal
            dan ruang khusus sivitas langsung terbuka.
          </p>
        </ScrollReveal>

        {/* Asymmetric Split: Open Guest Column vs Elevated Campus Account Card */}
        <div className="mt-12 grid grid-cols-1 items-start gap-10 lg:mt-14 lg:grid-cols-12 lg:gap-12">
          {/* Left: Guest Mode (Open on Canvas, No Box) */}
          <ScrollReveal className="flex flex-col justify-between lg:col-span-5 lg:pt-4">
            <div>
              <p className="text-xs font-bold text-selat-subtle">
                Tanpa perlu akun
              </p>
              <h3 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-selat-navy">
                Cuma mau lihat dulu?
              </h3>
              <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
                Langsung cek ruang belajar publik di kampusmu dari browser tanpa
                hambatan login.
              </p>

              <ul className="mt-7 divide-y divide-[#DCEBF7] border-y border-[#DCEBF7]">
                {GUEST_CAPABILITIES.map((item) => (
                  <li
                    key={item}
                    className="py-3.5 text-sm leading-relaxed font-medium text-selat-navy"
                  >
                    {item}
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
                <span>Cari ruang sekarang</span>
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
                Gratis dengan email resmi .ac.id
              </p>
              <h3 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-selat-navy sm:text-[26px]">
                Biar makin pas untuk keseharianmu.
              </h3>
              <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted sm:text-[15px]">
                Verifikasi sekali lewat OTP email kampus agar pengalaman mencari
                ruang lebih cepat, tersimpan, dan membuka unit khusus sivitas.
              </p>

              <ul className="mt-6 space-y-3 border-t border-[#E8F2FA] pt-6">
                {ACCOUNT_CAPABILITIES.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 text-sm leading-relaxed font-semibold text-selat-navy sm:text-[15px]"
                  >
                    <Check
                      className="mt-1 h-4 w-4 shrink-0 text-[#0C7BB8]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/masuk?tab=daftar"
                  className="selat-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-transform active:scale-[0.98]"
                >
                  <span>Daftar akun kampus</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/masuk?tab=masuk"
                  className="inline-flex min-h-[46px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-selat-link transition-colors hover:bg-[#EBF6FD] hover:text-selat-action-hover"
                >
                  Sudah punya akun? Masuk
                </Link>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
