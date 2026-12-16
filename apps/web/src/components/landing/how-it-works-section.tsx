"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowUp } from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/language-context";

const STEPS = [
  {
    title: { id: "Pilih kampusmu", en: "Pick your campus" },
    description: {
      id: "Cari universitasmu dan lihat daftar ruang belajar yang tersedia hari ini.",
      en: "Look up your university and see which study spaces are open today.",
    },
  },
  {
    title: { id: "Temukan yang pas", en: "Find the right fit" },
    description: {
      id: "Saring dan bandingkan ruang berdasarkan kepadatan, fasilitas, dan jam buka.",
      en: "Filter and compare rooms by how busy they are, facilities, and opening hours.",
    },
  },
  {
    title: { id: "Langsung berangkat", en: "Head straight there" },
    description: {
      id: "Tuju ruang yang paling lega dan kembali fokus mengerjakan tugasmu.",
      en: "Go to the roomiest spot and get back to your work.",
    },
  },
] as const;

const CYCLE_FILL_MS = 7200;
const CYCLE_HOLD_MS = 700;
const CYCLE_FADE_MS = 450;
const CYCLE_TOTAL_MS = CYCLE_FILL_MS + CYCLE_HOLD_MS + CYCLE_FADE_MS;

export function HowItWorksSection() {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const desktopTrackRef = useRef<HTMLDivElement | null>(null);
  const desktopBarRef = useRef<HTMLSpanElement | null>(null);
  const desktopSelyRef = useRef<HTMLDivElement | null>(null);
  const mobileBarRef = useRef<HTMLSpanElement | null>(null);
  const elapsedRef = useRef<number>(0);
  const hoveredRef = useRef<boolean>(false);

  const [inView, setInView] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const { language, tr } = useLanguage();

  const paintProgress = (
    progress: number,
    opacity: number,
    isWalking: boolean
  ) => {
    if (desktopBarRef.current) {
      desktopBarRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      desktopBarRef.current.style.opacity = opacity.toFixed(3);
    }
    if (desktopSelyRef.current && desktopTrackRef.current) {
      const trackWidth = desktopTrackRef.current.clientWidth;
      const selyWidth = desktopSelyRef.current.offsetWidth || 48;
      const maxTravel = Math.max(0, trackWidth - selyWidth);
      const x = progress * maxTravel;
      const stride = progress * Math.PI * 16;
      const bobY = isWalking ? -Math.abs(Math.sin(stride)) * 3.5 : 0;
      const tiltDeg = isWalking ? 2.5 + Math.sin(stride) * 3.5 : 0;
      desktopSelyRef.current.style.transform = `translate3d(${x.toFixed(2)}px, ${bobY.toFixed(2)}px, 0) rotate(${tiltDeg.toFixed(2)}deg)`;
      desktopSelyRef.current.style.opacity = opacity.toFixed(3);
    }
    if (mobileBarRef.current) {
      mobileBarRef.current.style.transform = `scaleY(${progress.toFixed(4)})`;
      mobileBarRef.current.style.opacity = opacity.toFixed(3);
    }
  };

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries.some((entry) => entry.isIntersecting));
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;

    let rafId: number;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(50, Math.max(0, now - lastTime));
      lastTime = now;

      if (!hoveredRef.current) {
        elapsedRef.current = (elapsedRef.current + dt) % CYCLE_TOTAL_MS;
      }

      const t = elapsedRef.current;
      let progress = 0;
      let opacity = 1;
      let isWalking = false;

      if (t <= CYCLE_FILL_MS) {
        progress = t / CYCLE_FILL_MS;
        opacity = 1;
        isWalking = !hoveredRef.current;
      } else if (t <= CYCLE_FILL_MS + CYCLE_HOLD_MS) {
        progress = 1;
        opacity = 1;
        isWalking = false;
      } else {
        const fadeT = (t - CYCLE_FILL_MS - CYCLE_HOLD_MS) / CYCLE_FADE_MS;
        progress = 1;
        opacity = Math.max(0, 1 - fadeT);
        isWalking = false;
      }

      paintProgress(progress, opacity, isWalking);

      const nextStep =
        progress < 1 / 3 ? 0 : progress < 2 / 3 ? 1 : 2;
      setActiveStep((prev) => (prev === nextStep ? prev : nextStep));

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [inView]);

  function handleSelectStep(idx: number) {
    // Jump continuous progress cleanly to the chosen step's zone
    const targetProgress = idx === 0 ? 0.08 : idx === 1 ? 0.42 : 0.76;
    elapsedRef.current = targetProgress * CYCLE_FILL_MS;
    setActiveStep(idx);
    paintProgress(targetProgress, 1, false);
  }

  function handleJumpToSearch() {
    if (typeof window === "undefined") return;
    const input = document.getElementById(
      "hero-campus-search"
    ) as HTMLInputElement | null;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      input?.focus({ preventScroll: true });
      return;
    }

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
      id="cara-pakai"
      aria-labelledby="heading-cara-pakai"
      className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-18 lg:py-28"
    >
      <div
        ref={sectionRef}
        className="border-t border-[#D3E7F7] pt-10 sm:pt-16 lg:pt-18"
      >
        <ScrollReveal className="max-w-2xl">
          <h2
            id="heading-cara-pakai"
            className="text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-selat-navy sm:text-4xl lg:text-[42px]"
          >
            {language === "en" ? (
              <>
                From searching to{" "}
                <span className="text-[#0A699E]">studying.</span>
              </>
            ) : (
              <>
                Dari mencari sampai{" "}
                <span className="text-[#0A699E]">mulai belajar.</span>
              </>
            )}
          </h2>
        </ScrollReveal>

        {/* Unified Continuous 0% -> 100% Progress Rail Across All 3 Steps */}
        <div
          onMouseEnter={() => {
            hoveredRef.current = true;
          }}
          onMouseLeave={() => {
            hoveredRef.current = false;
          }}
          className="relative mt-10 md:mt-8"
        >
          {/* Desktop Single Continuous Horizontal Rail + Walking Selly */}
          <div
            ref={desktopTrackRef}
            aria-hidden="true"
            className="relative mb-7 hidden pt-14 md:block"
          >
            <div
              ref={desktopSelyRef}
              className="pointer-events-none absolute bottom-[2px] left-0 w-12 origin-bottom select-none will-change-transform"
              style={{ transform: "translate3d(0px, 0px, 0)" }}
            >
              <Image
                src="/brand/sely-terbang.svg"
                alt=""
                width={241}
                height={268}
                className="h-auto w-full drop-shadow-[0_4px_8px_rgba(10,105,158,0.16)]"
              />
            </div>
            <div className="h-[2px] w-full overflow-hidden rounded-full bg-[#D5E9F8]">
              <span
                ref={desktopBarRef}
                className="block h-full w-full origin-left bg-[#0C7BB8] will-change-transform"
                style={{ transform: "scaleX(0)" }}
              />
            </div>
          </div>

          {/* Mobile Single Continuous Vertical Rail */}
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-0 w-[2px] overflow-hidden rounded-full bg-[#D5E9F8] md:hidden"
          >
            <span
              ref={mobileBarRef}
              className="block h-full w-full origin-top bg-[#0C7BB8] will-change-transform"
              style={{ transform: "scaleY(0)" }}
            />
          </div>

          <div className="grid grid-cols-1 gap-7 pl-5 md:grid-cols-3 md:gap-10 md:pl-0">
            {STEPS.map((stepItem, idx) => {
              const isActive = idx === activeStep;

              return (
                <ScrollReveal key={stepItem.title.id} delayMs={idx * 80}>
                  <button
                    type="button"
                    onClick={() => handleSelectStep(idx)}
                    aria-current={isActive ? "step" : undefined}
                    className="group flex w-full cursor-pointer flex-col text-left"
                  >
                    <h3
                      className={cn(
                        "text-lg font-bold tracking-[-0.015em] transition-colors duration-300 sm:text-xl",
                        isActive
                          ? "text-[#0A699E]"
                          : "text-selat-navy group-hover:text-[#0A699E]"
                      )}
                    >
                      {stepItem.title[language]}
                    </h3>
                    <p
                      className={cn(
                        "mt-2.5 text-sm leading-[1.68] font-medium transition-colors duration-300 sm:text-[15px]",
                        isActive ? "text-selat-navy/85" : "text-selat-muted"
                      )}
                    >
                      {stepItem.description[language]}
                    </p>
                  </button>
                </ScrollReveal>
              );
            })}
          </div>
        </div>

        {/* Honest Bottom Note + Functional Jump-to-Search CTA */}
        <ScrollReveal
          delayMs={120}
          className="mt-10 flex flex-col gap-4 rounded-3xl border border-[#DCEBF7] bg-white/85 px-5 py-5 sm:mt-16 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-7 sm:py-6"
        >
          <p className="max-w-2xl text-sm leading-relaxed font-medium text-selat-muted sm:text-[15px]">
            {tr(
              "Tanpa instal aplikasi. Langsung buka dari browser, dan cukup verifikasi email kampus bila fakultas mengaktifkan mode privat.",
              "No app to install. Just open it in your browser, and verify your campus email only if a faculty has turned on private mode."
            )}
          </p>

          <button
            type="button"
            onClick={handleJumpToSearch}
            className="selat-btn-primary inline-flex min-h-[44px] w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-transform active:scale-[0.98] sm:w-auto"
          >
            <span>{tr("Cari kampus sekarang", "Find your campus now")}</span>
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
        </ScrollReveal>
      </div>
    </section>
  );
}
