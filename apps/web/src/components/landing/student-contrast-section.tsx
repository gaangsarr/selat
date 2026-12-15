import React from "react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";

const BENEFITS = [
  {
    title: "Tidak lagi keliling sia-sia",
    description: "Tahu ruang mana yang masih lega sebelum berangkat.",
  },
  {
    title: "Lebih banyak waktu belajar",
    description: "Pakai jeda kuliah untuk fokus, bukan mencari kursi.",
  },
  {
    title: "Pilihan ruang lebih pas",
    description: "Sesuaikan dengan kebutuhan, dari area tenang hingga diskusi.",
  },
  {
    title: "Kenali sudut belajar baru",
    description: "Temukan ruang di fakultas lain yang belum pernah kamu coba.",
  },
] as const;

export function StudentContrastSection() {
  return (
    <section
      id="mengapa-selat"
      aria-labelledby="heading-mengapa-selat"
      className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-24 lg:py-28"
    >
      {/* Top Asymmetric Editorial Statement */}
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <ScrollReveal className="lg:col-span-6">
          <h2
            id="heading-mengapa-selat"
            className="text-[28px] leading-[1.16] font-semibold tracking-[-0.03em] text-selat-navy sm:text-4xl lg:text-[42px]"
          >
            Mencari tempat belajar seharusnya tidak lebih sulit dari{" "}
            <span className="text-[#0A699E]">belajarnya sendiri.</span>
          </h2>
        </ScrollReveal>

        <ScrollReveal
          delayMs={80}
          className="text-[15px] leading-[1.7] font-medium text-selat-muted sm:text-base lg:col-span-5 lg:col-start-8"
        >
          <p>
            Jangan habiskan waktu istirahat cuma buat keliling mencari kursi
            kosong. SELAT menyatukan info ruang belajar kampus dalam satu tempat
            agar kamu tahu tujuan sebelum melangkah.
          </p>
        </ScrollReveal>
      </div>

      {/* Bottom Open Typographic Band (No Boxes, No Dots, No Accordions) */}
      <div className="mt-14 border-t border-[#D3E7F7] pt-10 sm:mt-16 sm:pt-12">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10">
          {BENEFITS.map((item, idx) => (
            <ScrollReveal key={item.title} delayMs={idx * 70}>
              <h3 className="text-base font-bold tracking-[-0.015em] text-selat-navy sm:text-[17px]">
                {item.title}
              </h3>
              <p className="mt-2.5 text-sm leading-[1.65] font-medium text-selat-muted">
                {item.description}
              </p>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
