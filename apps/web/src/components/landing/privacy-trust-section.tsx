"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check } from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { SelyPeek } from "@/components/landing/sely-peek";
import { useLanguage } from "@/lib/i18n/language-context";

const IMAGE_W = 1024;
const IMAGE_H = 556;

// Exact ROI include polygon (normalized 0..1) verified against detector.py apply_roi_filter:
// Covers all student seating blocks while excluding chalkboard, podium, doorway, and standing lecturer.
const ROI_VERTICES: readonly (readonly [number, number])[] = [
  [0.006, 0.235],
  [0.22, 0.265],
  [0.435, 0.34],
  [0.53, 0.365],
  [0.585, 0.145],
  [0.996, 0.155],
  [0.996, 0.985],
  [0.006, 0.945],
] as const;

const ROI_POINTS_PX = ROI_VERTICES.map(([nx, ny]) => [
  Math.round(nx * IMAGE_W),
  Math.round(ny * IMAGE_H),
]) as [number, number][];

const ROI_POLYGON_POINTS = ROI_POINTS_PX.map(([x, y]) => `${x},${y}`).join(" ");

const ROI_INNER_PATH =
  ROI_POINTS_PX.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ") +
  " Z";

// Outer frame minus inner ROI polygon (evenodd) to gently dim everything outside the include area.
const ROI_OUTSIDE_MASK_PATH = `M0 0 H${IMAGE_W} V${IMAGE_H} H0 Z ${ROI_INNER_PATH}`;

// Exact 37 in-ROI head boxes [x, y, w, h] from real yolo26n-head.onnx (960 px) inference on this photo.
const IN_ROI_HEAD_BOXES: readonly (readonly [number, number, number, number])[] = [
  [788, 340, 136, 130],
  [802, 251, 55, 59],
  [220, 226, 57, 59],
  [147, 208, 58, 55],
  [473, 243, 44, 49],
  [83, 160, 49, 48],
  [633, 118, 23, 27],
  [688, 166, 26, 28],
  [729, 131, 27, 27],
  [753, 211, 45, 45],
  [405, 211, 41, 44],
  [301, 196, 36, 42],
  [744, 99, 20, 22],
  [703, 99, 22, 23],
  [260, 190, 34, 37],
  [827, 105, 25, 25],
  [175, 159, 29, 29],
  [840, 148, 30, 31],
  [777, 136, 25, 27],
  [467, 213, 29, 33],
  [896, 104, 29, 28],
  [666, 126, 22, 24],
  [33, 170, 46, 43],
  [934, 194, 44, 46],
  [613, 155, 23, 24],
  [222, 174, 32, 34],
  [996, 179, 28, 49],
  [962, 106, 31, 27],
  [911, 154, 31, 29],
  [41, 151, 42, 37],
  [390, 197, 28, 30],
  [704, 215, 50, 49],
  [12, 142, 41, 39],
  [662, 90, 25, 25],
  [346, 185, 31, 33],
  [96, 196, 56, 56],
  [641, 160, 26, 28],
] as const;

// Exact 1 out-of-ROI head box [x, y, w, h] (standing lecturer at front podium).
const IGNORED_HEAD_BOXES: readonly (readonly [number, number, number, number])[] =
  [[485, 105, 18, 22]] as const;

const TOTAL_FULL_COUNT = IN_ROI_HEAD_BOXES.length + IGNORED_HEAD_BOXES.length;
const TOTAL_ROI_COUNT = IN_ROI_HEAD_BOXES.length;
const TOTAL_IGNORED_COUNT = IGNORED_HEAD_BOXES.length;

const PRIVACY_PILLARS = [
  {
    title: { id: "Privasi sejak rancangan", en: "Private by design" },
    shortLead: { id: "Tanpa pengenalan wajah", en: "No facial recognition" },
    shortDesc: {
      id: "tidak melacak identitas siapa pun.",
      en: "never tracks anyone's identity.",
    },
    description: {
      id: "Tidak ada pengenalan wajah ataupun pelacakan identitas siapa pun.",
      en: "No facial recognition, and no tracking of anyone's identity.",
    },
  },
  {
    title: {
      id: "Diproses lokal dengan zona hitung (ROI)",
      en: "Processed locally, with a counting zone (ROI)",
    },
    shortLead: { id: "Diproses lokal + ROI", en: "Processed locally + ROI" },
    shortDesc: {
      id: "gambar langsung dihapus dari memori, area luar zona belajar diabaikan.",
      en: "frames are wiped right away and areas outside study zones are ignored.",
    },
    description: {
      id: "Gambar diolah di jaringan kampus lalu langsung dihapus dari memori. Operator bisa membatasi poligon area agar podium atau koridor tidak ikut terhitung.",
      en: "Frames are processed on the campus network and wiped from memory right away. Operators can draw a polygon so podiums or hallways aren't counted.",
    },
  },
  {
    title: { id: "Hanya data yang diperlukan", en: "Only the data that's needed" },
    shortLead: { id: "Hanya kirim angka", en: "Numbers only" },
    shortDesc: {
      id: "server cuma menerima perkiraan jumlah orang dan waktu pembaruan.",
      en: "the server only gets an estimated headcount and a timestamp.",
    },
    description: {
      id: "Yang dikirim ke server hanyalah angka perkiraan jumlah orang dan waktu pembaruan.",
      en: "All that's sent to the server is an estimated headcount and a timestamp.",
    },
  },
] as const;

export function PrivacyTrustSection() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [roiActive, setRoiActive] = useState(false);
  const { language, tr } = useLanguage();
  const isEn = language === "en";

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries.some((entry) => entry.isIntersecting));
      },
      { threshold: 0.25 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setRoiActive(true);
      return;
    }
    if (!isVisible || isHovered) return;

    const durationMs = roiActive ? 4200 : 2800;
    const timer = window.setTimeout(() => {
      setRoiActive((prev) => !prev);
    }, durationMs);

    return () => window.clearTimeout(timer);
  }, [isVisible, isHovered, roiActive]);

  const activeCount = roiActive ? TOTAL_ROI_COUNT : TOTAL_FULL_COUNT;

  return (
    <section
      id="privasi-teknologi"
      aria-labelledby="heading-privasi-teknologi"
      className="relative w-full overflow-x-clip"
    >
      {/* Maskot Selly mengintip tipis dari tepi kanan atas viewport */}
      <SelyPeek
        side="right"
        src="/brand/sely-diam.svg"
        width={241}
        height={260}
        restRotateClass="-rotate-[16deg]"
        delayMs={120}
        className="hidden md:block md:top-24 md:-right-8 md:w-[86px] lg:top-40 lg:-right-8 lg:w-[104px] min-[1440px]:top-44 min-[1440px]:-right-8 min-[1440px]:w-[126px] 2xl:top-44 2xl:-right-7 2xl:w-[144px]"
      />

      <div className="relative z-10 mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-18 lg:py-28">
      <div className="border-t border-[#D3E7F7] pt-10 sm:pt-16 lg:pt-18">
        {/* Section Heading */}
        <ScrollReveal className="max-w-2xl">
          <h2
            id="heading-privasi-teknologi"
            className="text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-selat-navy sm:text-4xl lg:text-[42px]"
          >
            {isEn ? (
              <>
                Counting people,{" "}
                <span className="text-[#0A699E]">not recognizing faces.</span>
              </>
            ) : (
              <>
                Menghitung jumlah orang,{" "}
                <span className="text-[#0A699E]">bukan mengenali wajah.</span>
              </>
            )}
          </h2>
          <p className="mt-2.5 text-sm leading-[1.68] font-medium text-selat-muted sm:mt-3 sm:text-base">
            {tr(
              "SELAT memanfaatkan infrastruktur kamera yang sudah ada di kampus menjadi informasi kepadatan ruang, lengkap dengan batas zona hitung (ROI) agar hanya area belajar yang dihitung.",
              "SELAT turns the cameras campuses already have into room occupancy info, with a counting zone (ROI) so only study areas are counted."
            )}
          </p>
        </ScrollReveal>

        {/* Real Detection + Automated ROI Polygon -> Privacy Boundary -> Single Count */}
        <ScrollReveal delayMs={80} className="mt-8 sm:mt-12 lg:mt-14">
          <div
            ref={containerRef}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            className="grid grid-cols-1 items-center gap-4 sm:gap-6 lg:grid-cols-[1.15fr_auto_0.85fr] lg:gap-12"
          >
            {/* Left: Actual Local Detection Frame with Automated ROI Polygon Showcase */}
            <div>
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-bold sm:mb-3">
                <span className="text-selat-navy">
                  {tr("Di dalam jaringan lokal kampus", "Inside the campus network")}
                </span>
                <span className="font-mono whitespace-nowrap text-[#0A699E] transition-colors duration-500">
                  {roiActive
                    ? tr("Poligon ROI aktif", "ROI polygon on")
                    : tr("Semua area kamera", "Full camera view")}
                </span>
              </div>

              <div className="relative overflow-hidden rounded-2xl border border-[#CBE4F8] bg-[#EEF7FD] shadow-[0_18px_42px_-24px_rgba(30,43,79,0.22)]">
                <Image
                  src="/images/privacy-classroom-base.jpg"
                  alt={tr(
                    "Hasil deteksi lokal model SELAT pada ruang kelas dengan poligon ROI yang hanya menghitung kursi mahasiswa dan mengabaikan area podium depan",
                    "SELAT's on-site detection in a classroom, with an ROI polygon that counts only student seats and ignores the podium at the front"
                  )}
                  width={IMAGE_W}
                  height={IMAGE_H}
                  unoptimized
                  className="block h-auto w-full select-none object-cover"
                />

                {/* Precision SVG Detection + ROI Layer (100% real YOLO26 960px coordinates) */}
                <svg
                  viewBox={`0 0 ${IMAGE_W} ${IMAGE_H}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {/* Dim area outside ROI include polygon when ROI phase is active */}
                  <path
                    d={ROI_OUTSIDE_MASK_PATH}
                    fill="#0F172A"
                    fillOpacity={roiActive ? 0.5 : 0}
                    fillRule="evenodd"
                    style={{ transition: "fill-opacity 650ms ease" }}
                  />

                  {/* Subtle sky-blue tint inside ROI polygon */}
                  <polygon
                    points={ROI_POLYGON_POINTS}
                    fill="#38B6F5"
                    fillOpacity={roiActive ? 0.06 : 0}
                    style={{ transition: "fill-opacity 650ms ease" }}
                  />

                  {/* 37 real student heads inside ROI */}
                  {IN_ROI_HEAD_BOXES.map(([x, y, w, h], idx) => (
                    <rect
                      key={`in-${idx}`}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={3}
                      fill="none"
                      stroke="#38B6F5"
                      strokeWidth={2.4}
                    />
                  ))}

                  {/* 1 real head outside ROI (standing lecturer at podium) */}
                  {IGNORED_HEAD_BOXES.map(([x, y, w, h], idx) => (
                    <g key={`ign-${idx}`}>
                      <rect
                        x={x}
                        y={y}
                        width={w}
                        height={h}
                        rx={3}
                        fill="none"
                        stroke={roiActive ? "#E2E8F0" : "#38B6F5"}
                        strokeWidth={roiActive ? 2 : 2.4}
                        strokeDasharray={roiActive ? "5 3" : undefined}
                        opacity={roiActive ? 0.82 : 1}
                        style={{
                          transition:
                            "stroke 500ms ease, opacity 500ms ease, stroke-width 500ms ease",
                        }}
                      />
                      {/* Crisp tag marking excluded zone head */}
                      <g
                        opacity={roiActive ? 1 : 0}
                        style={{ transition: "opacity 500ms ease 180ms" }}
                      >
                        <rect
                          x={x - 36}
                          y={y - 28}
                          width={90}
                          height={21}
                          rx={5}
                          fill="#0F172A"
                          fillOpacity={0.86}
                        />
                        <text
                          x={x + 9}
                          y={y - 14}
                          textAnchor="middle"
                          fill="#F1F5F9"
                          fontSize={11}
                          fontWeight={600}
                          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        >
                          {tr("di luar ROI", "outside ROI")}
                        </text>
                      </g>
                    </g>
                  ))}

                  {/* ROI Include Polygon Border + Corner Vertex Handles */}
                  <g
                    opacity={roiActive ? 1 : 0}
                    style={{ transition: "opacity 600ms ease" }}
                  >
                    <polygon
                      points={ROI_POLYGON_POINTS}
                      fill="none"
                      stroke="#38B6F5"
                      strokeWidth={3.2}
                      strokeLinejoin="round"
                    />
                    {ROI_POINTS_PX.map(([px, py], idx) => (
                      <circle
                        key={`v-${idx}`}
                        cx={px}
                        cy={py}
                        r={5.5}
                        fill="#FFFFFF"
                        stroke="#0C7BB8"
                        strokeWidth={2.5}
                      />
                    ))}
                  </g>
                </svg>

                {/* Subtle dissolve along right edge approaching network boundary on desktop */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 hidden w-20 lg:block"
                  style={{
                    background:
                      "linear-gradient(90deg, rgba(247, 251, 254, 0) 0%, rgba(247, 251, 254, 0.82) 100%)",
                  }}
                />
              </div>

              <p className="mt-2 text-xs font-medium text-selat-subtle sm:hidden">
                {tr(
                  "Uji lokal 960 px: hanya menghitung kursi belajar, gambar tidak disimpan.",
                  "Local 960 px test: counts study seats only, no images are saved."
                )}
              </p>
              <p className="mt-2.5 hidden text-xs font-medium text-selat-subtle sm:block">
                {tr(
                  "Hasil uji lokal model deteksi kepala SELAT (input 960 px): poligon ROI hanya menghitung kursi mahasiswa, mengabaikan area podium depan, dan tidak menyimpan gambar ke disk.",
                  "Local test of SELAT's head-detection model (960 px input): the ROI polygon counts only student seats, ignores the podium at the front, and never saves images to disk."
                )}
              </p>
            </div>

            {/* Center: Privacy Boundary Line */}
            <div
              aria-hidden="true"
              className="flex items-center gap-3 py-0.5 lg:flex-col lg:gap-4 lg:py-2"
            >
              <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#0C7BB8]/55 to-transparent lg:h-28 lg:w-px lg:bg-gradient-to-b" />
              <span className="shrink-0 font-mono text-[11px] font-bold tracking-tight text-[#0A699E] lg:[writing-mode:vertical-rl]">
                {tr("Batas jaringan kampus", "Campus network boundary")}
              </span>
              <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#0C7BB8]/55 to-transparent lg:h-28 lg:w-px lg:bg-gradient-to-b" />
            </div>

            {/* Right: Compact Horizontal Strip on Mobile (< lg), Open Centered Number on Desktop (>= lg) */}
            <div className="flex items-center gap-4 rounded-2xl border border-[#D4E9F8] bg-white px-4 py-3.5 shadow-[0_10px_26px_-18px_rgba(30,43,79,0.14)] sm:gap-5 sm:px-5 sm:py-4 lg:flex-col lg:items-center lg:justify-center lg:gap-0 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:py-2 lg:text-center lg:shadow-none">
              <p className="hidden text-xs font-bold text-selat-subtle lg:block">
                {tr("Yang keluar ke server SELAT", "What leaves for the SELAT server")}
              </p>
              <p
                aria-live="polite"
                className="min-w-[68px] shrink-0 text-center text-[52px] leading-none font-bold tracking-[-0.05em] text-[#0A699E] tabular-nums sm:min-w-[80px] sm:text-[64px] lg:mt-3 lg:min-w-0 lg:text-[104px]"
              >
                {activeCount}
              </p>
              <div className="min-w-0 flex-1 lg:flex-none">
                <p className="text-[11px] font-bold text-selat-subtle lg:hidden">
                  {tr("Yang keluar ke server SELAT", "What leaves for the SELAT server")}
                </p>
                <p className="mt-0.5 text-sm font-bold text-selat-navy sm:text-base lg:mt-3">
                  {tr("orang terdeteksi", "people detected")}
                </p>
                <p className="mt-0.5 font-mono text-[11px] font-medium text-selat-muted sm:text-xs lg:mt-1">
                  {tr(
                    "0 foto, 0 video, 0 identitas",
                    "0 photos, 0 videos, 0 identities"
                  )}
                </p>
                <p
                  className={`mt-1 min-h-[16px] font-mono text-[11px] font-semibold text-[#0A699E] transition-opacity duration-500 lg:mt-2 lg:min-h-[18px] ${
                    roiActive ? "opacity-100" : "opacity-0"
                  }`}
                >
                  {tr(
                    `${TOTAL_IGNORED_COUNT} di luar zona ROI diabaikan`,
                    `${TOTAL_IGNORED_COUNT} outside the ROI ignored`
                  )}
                </p>
              </div>
            </div>
          </div>
        </ScrollReveal>

        {/* Mobile (< md): Compact Integrated 3-Point Privacy Summary */}
        <ul className="mt-5 space-y-2.5 md:hidden">
          {PRIVACY_PILLARS.map((pillar) => (
            <li
              key={pillar.title.id}
              className="flex items-start gap-2.5 text-xs leading-relaxed font-medium text-selat-muted"
            >
              <span
                className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#DDF3FD] text-[#0A699E]"
                aria-hidden="true"
              >
                <Check className="h-3 w-3" />
              </span>
              <span>
                <strong className="font-bold text-selat-navy">
                  {pillar.shortLead[language]}:
                </strong>{" "}
                {pillar.shortDesc[language]}
              </span>
            </li>
          ))}
        </ul>

        {/* Tablet & Desktop (>= md): 3 Clean Open Typographic Privacy Pillars */}
        <div className="mt-14 hidden grid-cols-3 gap-10 border-t border-[#D3E7F7] pt-10 md:grid">
          {PRIVACY_PILLARS.map((pillar, idx) => (
            <ScrollReveal key={pillar.title.id} delayMs={idx * 70}>
              <h3 className="text-base font-bold tracking-[-0.015em] text-selat-navy sm:text-[17px]">
                {pillar.title[language]}
              </h3>
              <p className="mt-2.5 text-sm leading-[1.68] font-medium text-selat-muted">
                {pillar.description[language]}
              </p>
            </ScrollReveal>
          ))}
        </div>
      </div>
      </div>
    </section>
  );
}
