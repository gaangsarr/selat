import React from "react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { SelyPeek } from "@/components/landing/sely-peek";
import { getServerLanguage } from "@/lib/i18n/server";

const BENEFITS = [
  {
    title: {
      id: "Tidak lagi keliling sia-sia",
      en: "No more wandering around",
    },
    description: {
      id: "Tahu ruang mana yang masih lega sebelum berangkat.",
      en: "Know which rooms still have space before you leave.",
    },
  },
  {
    title: { id: "Lebih banyak waktu belajar", en: "More time to study" },
    description: {
      id: "Pakai jeda kuliah untuk fokus, bukan mencari kursi.",
      en: "Spend the gap between classes focusing, not hunting for a seat.",
    },
  },
  {
    title: { id: "Pilihan ruang lebih pas", en: "A room that fits" },
    description: {
      id: "Sesuaikan dengan kebutuhan, dari area tenang hingga diskusi.",
      en: "Match it to what you need, from quiet zones to group discussion.",
    },
  },
  {
    title: { id: "Kenali sudut belajar baru", en: "Discover new study spots" },
    description: {
      id: "Temukan ruang di fakultas lain yang belum pernah kamu coba.",
      en: "Find rooms in other faculties you've never tried.",
    },
  },
] as const;

export async function StudentContrastSection() {
  const language = await getServerLanguage();
  const isEn = language === "en";

  return (
    <section
      id="mengapa-selat"
      aria-labelledby="heading-mengapa-selat"
      className="relative w-full overflow-x-clip"
    >
      {/* Maskot Selly mengintip dari tepi kanan atas */}
      <SelyPeek
        side="right"
        src="/brand/sely-kedip.svg"
        width={241}
        height={260}
        restRotateClass="-rotate-[18deg]"
        delayMs={120}
        className="top-1 -right-4 w-[66px] sm:top-2 sm:-right-6 sm:w-[84px] md:top-3 md:-right-7 md:w-[94px] xl:top-4 xl:-right-8 xl:w-[112px] min-[1440px]:top-10 min-[1440px]:-right-8 min-[1440px]:w-[130px] 2xl:top-12 2xl:-right-7 2xl:w-[154px]"
      />

      <div className="relative z-10 mx-auto max-w-[1280px] px-4 pt-20 pb-16 sm:px-6 sm:py-24 lg:py-28">
        {/* Top Asymmetric Editorial Statement */}
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <ScrollReveal className="lg:col-span-6">
            <h2
              id="heading-mengapa-selat"
              className="text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-selat-navy sm:text-4xl lg:text-[42px]"
            >
              {isEn ? (
                <>
                  Finding a place to study shouldn&rsquo;t be harder than{" "}
                  <span className="text-[#0A699E]">the studying itself.</span>
                </>
              ) : (
                <>
                  Mencari tempat belajar seharusnya tidak lebih sulit dari{" "}
                  <span className="text-[#0A699E]">belajarnya sendiri.</span>
                </>
              )}
            </h2>
          </ScrollReveal>

          <ScrollReveal
            delayMs={80}
            className="text-[15px] leading-[1.7] font-medium text-selat-muted sm:text-base lg:col-span-5 lg:col-start-8"
          >
            <p>
              {isEn
                ? "Don't burn your break walking around looking for an empty seat. SELAT brings campus study space info into one place, so you know where you're headed before you set off."
                : "Jangan habiskan waktu istirahat cuma buat keliling mencari kursi kosong. SELAT menyatukan info ruang belajar kampus dalam satu tempat agar kamu tahu tujuan sebelum melangkah."}
            </p>
          </ScrollReveal>
        </div>

        {/* Bottom Open Typographic Band (No Boxes, No Dots, No Accordions) */}
        <div className="mt-14 border-t border-[#D3E7F7] pt-10 sm:mt-16 sm:pt-12">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10">
            {BENEFITS.map((item, idx) => (
              <ScrollReveal key={item.title.id} delayMs={idx * 70}>
                <h3 className="text-base font-bold tracking-[-0.015em] text-selat-navy sm:text-[17px]">
                  {item.title[language]}
                </h3>
                <p className="mt-2.5 text-sm leading-[1.65] font-medium text-selat-muted">
                  {item.description[language]}
                </p>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
