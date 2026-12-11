"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import useEmblaCarousel from "embla-carousel-react";
import Autoplay from "embla-carousel-autoplay";
import { cn } from "@/lib/utils";
import type { Room } from "@/lib/types";

interface HeroSliderProps {
  rooms: Room[];
  quietCount: number;
  onJumpToRooms: (onlyQuiet?: boolean) => void;
}

export function HeroSlider({
  rooms,
  quietCount,
  onJumpToRooms,
}: HeroSliderProps) {
  const router = useRouter();
  const [selectedIndex, setSelectedIndex] = useState(0);

  const autoplayPlugin = useMemo(
    () =>
      Autoplay({
        delay: 4500,
        stopOnInteraction: false,
        stopOnMouseEnter: true,
      }),
    []
  );

  const [emblaRef, emblaApi] = useEmblaCarousel(
    { loop: true, align: "center" },
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? []
      : [autoplayPlugin]
  );

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelectedIndex(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on("select", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi, onSelect]);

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
      className="relative overflow-hidden pt-5 pb-8 sm:pt-8 sm:pb-10"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="relative rounded-3xl border border-white/80 bg-white/45 px-4 py-7 backdrop-blur-[2px] sm:px-10 sm:py-10">
          {/* Decorative Soft Clouds matching Figma V3 */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-6 left-8 hidden h-10 w-24 rounded-full bg-white/75 blur-[1px] md:block"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-8 right-12 hidden h-9 w-20 rounded-full bg-white/75 blur-[1px] md:block"
          />

          <div className="grid items-center gap-6 lg:grid-cols-[1fr_220px]">
            {/* Embla Carousel Viewport */}
            <div className="overflow-hidden" ref={emblaRef}>
              <div className="flex">
                {/* Slide 1 (Verbatim Figma #457:7330) */}
                <div className="min-w-0 flex-[0_0_100%] px-1 text-center lg:text-left">
                  <h1 className="text-2xl leading-[1.26] font-bold tracking-tight text-selat-navy sm:text-4xl lg:text-[42px]">
                    Belajar lebih{" "}
                    <span className="font-extrabold text-selat-blue italic">
                      tenang
                    </span>{" "}
                    di kampus
                  </h1>
                  <p className="mx-auto mt-2.5 max-w-xl text-sm font-medium text-selat-muted sm:text-[17px] lg:mx-0">
                    Cek ruang yang masih lega sebelum berangkat.
                  </p>
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={() => onJumpToRooms(false)}
                      className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-all"
                    >
                      Lihat ruang
                    </button>
                  </div>
                </div>

                {/* Slide 2 (Live count + Verbatim Figma #457:7415) */}
                <div className="min-w-0 flex-[0_0_100%] px-1 text-center lg:text-left">
                  <h2 className="text-2xl leading-[1.26] font-bold tracking-tight text-selat-navy sm:text-4xl lg:text-[42px]">
                    {quietCount} ruang masih{" "}
                    <span className="font-extrabold text-selat-blue italic">
                      sepi
                    </span>
                  </h2>
                  <p className="mx-auto mt-2.5 max-w-xl text-sm font-medium text-selat-muted sm:text-[17px] lg:mx-0">
                    {quietSubtitle}
                  </p>
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={() => onJumpToRooms(true)}
                      className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-all"
                    >
                      Lihat ruang sepi
                    </button>
                  </div>
                </div>

                {/* Slide 3 (Verbatim Figma #457:7477) */}
                <div className="min-w-0 flex-[0_0_100%] px-1 text-center lg:text-left">
                  <h2 className="text-2xl leading-[1.26] font-bold tracking-tight text-selat-navy sm:text-4xl lg:text-[42px]">
                    Bandingkan sampai{" "}
                    <span className="font-extrabold text-selat-blue italic">
                      3 ruang
                    </span>
                  </h2>
                  <p className="mx-auto mt-2.5 max-w-xl text-sm font-medium text-selat-muted sm:text-[17px] lg:mx-0">
                    Lihat jam buka dan fasilitas berdampingan.
                  </p>
                  <div className="mt-5">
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

            {/* Mascot Sely Slot (Sized + Priority per R-40) */}
            <div className="flex flex-col items-center justify-center">
              <Image
                src={mascotSrc}
                alt="Maskot Sely menemani pencarian ruang belajar"
                width={156}
                height={170}
                priority
                className="h-[124px] w-[114px] sm:h-[164px] sm:w-[150px]"
              />
              <div
                aria-hidden="true"
                className="mt-1 h-2.5 w-24 rounded-full bg-[#3E95DB]/15"
              />
            </div>
          </div>

          {/* Accessible 44x44px Slide Indicator Hit Targets */}
          <div
            className="mt-4 flex items-center justify-center gap-1 lg:justify-start"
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
                  onClick={() => emblaApi?.scrollTo(idx)}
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
      </div>
    </section>
  );
}
