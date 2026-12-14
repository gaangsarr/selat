"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { Room } from "@/lib/types";

interface HeroSliderProps {
  rooms: Room[];
  quietCount: number;
  onJumpToRooms: (onlyQuiet?: boolean) => void;
}

const SLIDE_COUNT = 3;

export function HeroSlider({
  rooms,
  quietCount,
  onJumpToRooms,
}: HeroSliderProps) {
  const router = useRouter();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (isPaused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setSelectedIndex((prev) => (prev + 1) % SLIDE_COUNT);
    }, 4500);

    return () => window.clearInterval(timer);
  }, [isPaused]);

  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = touchStartX.current - endX;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta > 0) {
      setSelectedIndex((prev) => (prev + 1) % SLIDE_COUNT);
    } else {
      setSelectedIndex((prev) => (prev - 1 + SLIDE_COUNT) % SLIDE_COUNT);
    }
  }

  const quietSubtitle = useMemo(() => {
    const quietRooms = rooms.filter(
      (r) => r.status === "Kosong" || r.status === "Sepi"
    );
    if (quietRooms.length >= 2) {
      return `${quietRooms[0].name} dan ${quietRooms[1].name} masih lega.`;
    }
    if (quietRooms.length === 1) {
      return `${quietRooms[0].name} masih lega untuk belajar sekarang.`;
    }
    return "Pantau daftar ruang di bawah untuk melihat pembaruan kapasitas.";
  }, [rooms]);

  const mascotSrc =
    selectedIndex === 0
      ? "/brand/sely-diam.svg"
      : selectedIndex === 1
        ? "/brand/sely-senyum.svg"
        : "/brand/sely-lambai.svg";

  return (
    <section
      aria-label="Sorotan ruang belajar SELAT"
      className="relative overflow-hidden pt-4 pb-5 sm:pt-7 sm:pb-8"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="relative rounded-3xl border border-white/85 bg-white/60 px-4 py-5 shadow-[0_12px_32px_-18px_rgba(30,43,79,0.12)] backdrop-blur-sm sm:px-10 sm:py-8 lg:px-14 lg:py-9">
          <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-8">
            {/* Left Column: Exact-Width Slider Viewport + Slide Indicators */}
            <div
              className="order-last min-w-0 lg:order-first"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <div className="w-full overflow-hidden">
                <div
                  className="flex transition-transform duration-500 ease-out"
                  style={{ transform: `translateX(-${selectedIndex * 100}%)` }}
                >
                  {/* Slide 1 */}
                  <div className="w-full min-w-0 shrink-0 grow-0 basis-full px-2 pb-4 text-center lg:px-3 lg:pb-6 lg:text-left">
                    <h1 className="text-[22px] leading-[1.24] font-bold tracking-tight text-selat-navy sm:text-4xl lg:text-[42px]">
                      Belajar lebih{" "}
                      <span className="pr-1 font-extrabold text-selat-blue italic">
                        tenang
                      </span>{" "}
                      di kampus
                    </h1>
                    <p className="mx-auto mt-2 max-w-xl text-sm font-medium text-selat-muted sm:text-[17px] lg:mx-0">
                      Cek ruang yang masih lega sebelum berangkat.
                    </p>
                    <div className="mt-4 lg:mt-5">
                      <button
                        type="button"
                        onClick={() => onJumpToRooms(false)}
                        className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-all"
                      >
                        Lihat ruang
                      </button>
                    </div>
                  </div>

                  {/* Slide 2 */}
                  <div className="w-full min-w-0 shrink-0 grow-0 basis-full px-2 pb-4 text-center lg:px-3 lg:pb-6 lg:text-left">
                    <h2 className="text-[22px] leading-[1.24] font-bold tracking-tight text-selat-navy sm:text-4xl lg:text-[42px]">
                      {quietCount} ruang masih{" "}
                      <span className="pr-1 font-extrabold text-selat-blue italic">
                        sepi
                      </span>
                    </h2>
                    <p className="mx-auto mt-2 max-w-xl text-sm font-medium text-selat-muted sm:text-[17px] lg:mx-0">
                      {quietSubtitle}
                    </p>
                    <div className="mt-4 lg:mt-5">
                      <button
                        type="button"
                        onClick={() => onJumpToRooms(true)}
                        className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-all"
                      >
                        Lihat ruang sepi
                      </button>
                    </div>
                  </div>

                  {/* Slide 3 */}
                  <div className="w-full min-w-0 shrink-0 grow-0 basis-full px-2 pb-4 text-center lg:px-3 lg:pb-6 lg:text-left">
                    <h2 className="text-[22px] leading-[1.24] font-bold tracking-tight text-selat-navy sm:text-4xl lg:text-[42px]">
                      Bandingkan sampai{" "}
                      <span className="pr-1 font-extrabold text-selat-blue italic">
                        3 ruang
                      </span>
                    </h2>
                    <p className="mx-auto mt-2 max-w-xl text-sm font-medium text-selat-muted sm:text-[17px] lg:mx-0">
                      Lihat jam buka dan fasilitas berdampingan.
                    </p>
                    <div className="mt-4 lg:mt-5">
                      <button
                        type="button"
                        onClick={() => router.push("/bandingkan")}
                        className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-all"
                      >
                        Coba bandingkan
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Accessible 44x44px Slide Indicator Hit Targets */}
              <div
                className="-mt-1 flex items-center justify-center gap-1 lg:justify-start lg:px-3"
                role="tablist"
                aria-label="Pilih slide sorotan"
              >
                {[0, 1, 2].map((idx) => {
                  const active = selectedIndex === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-label={`Tampilkan slide ${idx + 1}`}
                      onClick={() => setSelectedIndex(idx)}
                      className="inline-flex h-11 w-9 cursor-pointer items-center justify-center"
                    >
                      <span
                        className={cn(
                          "block h-2 rounded-full transition-all duration-200",
                          active
                            ? "w-6 bg-[#0C7BB8]"
                            : "w-2 bg-selat-navy/25 hover:bg-selat-navy/45"
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Column on Desktop / Top Mascot on Mobile */}
            <div className="order-first flex items-center justify-center lg:order-last lg:justify-end">
              <Image
                src={mascotSrc}
                alt="Maskot Sely menemani pencarian ruang belajar"
                width={241}
                height={264}
                priority
                className="h-[96px] w-auto object-contain drop-shadow-[0_10px_18px_rgba(30,43,79,0.08)] sm:h-[124px] lg:h-[178px]"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
