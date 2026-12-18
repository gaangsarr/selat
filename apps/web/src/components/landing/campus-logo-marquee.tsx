import fs from "node:fs";
import path from "node:path";
import React from "react";
import type { Language } from "@/lib/i18n/config";
import { getServerLanguage } from "@/lib/i18n/server";

const ALLOWED_EXTENSIONS = new Set([".png", ".svg", ".webp", ".jpg", ".jpeg"]);

interface LogoAsset {
  src: string;
  alt: string;
  isWide?: boolean;
}

const CAMPUS_LABELS: Record<
  string,
  { alt: string; order: number; isWide?: boolean }
> = {
  ui: { alt: "Logo Universitas Indonesia", order: 0 },
  ipb: { alt: "Logo IPB University", order: 1 },
  itpln: { alt: "Logo Institut Teknologi PLN", order: 2 },
  ugm: { alt: "Logo Universitas Gadjah Mada", order: 3 },
  unpad: { alt: "Logo Universitas Padjadjaran", order: 4 },
  upi: { alt: "Logo Universitas Pendidikan Indonesia", order: 5 },
  telkom: { alt: "Logo Telkom University", order: 6 },
  unila: { alt: "Logo Universitas Lampung", order: 7 },
  poltekkes_tjk: {
    alt: "Logo Poltekkes Kemenkes Tanjungkarang",
    order: 8,
    isWide: true,
  },
};

/** "Logo Universitas Indonesia" -> "Universitas Indonesia logo" untuk bahasa Inggris. */
function localizeLogoAlt(alt: string, language: Language): string {
  if (language === "id") return alt;
  const name = alt.replace(/^Logo\s+/, "");
  return name === "universitas" ? "University logo" : `${name} logo`;
}

function readCampusLogos(): LogoAsset[] {
  const dirPath = path.join(process.cwd(), "public", "images", "campuses");
  if (!fs.existsSync(dirPath)) return [];

  const files = fs
    .readdirSync(dirPath)
    .filter((file) => {
      const ext = path.extname(file).toLowerCase();
      return ALLOWED_EXTENSIONS.has(ext);
    })
    .sort((a, b) => {
      const keyA = path.basename(a, path.extname(a)).toLowerCase();
      const keyB = path.basename(b, path.extname(b)).toLowerCase();
      const rankA = CAMPUS_LABELS[keyA]?.order ?? 99;
      const rankB = CAMPUS_LABELS[keyB]?.order ?? 99;
      if (rankA !== rankB) return rankA - rankB;
      return a.localeCompare(b, "id");
    });

  return files.map((file) => {
    const key = path.basename(file, path.extname(file)).toLowerCase();
    const mapped = CAMPUS_LABELS[key];
    const cleanName = path
      .basename(file, path.extname(file))
      .replace(/[-_]+/g, " ")
      .trim();
    return {
      src: `/images/campuses/${encodeURIComponent(file)}`,
      alt: mapped?.alt ?? (cleanName ? `Logo ${cleanName}` : "Logo universitas"),
      isWide: Boolean(mapped?.isWide),
    };
  });
}

export async function CampusLogoMarquee() {
  const language = await getServerLanguage();
  const logos = readCampusLogos().map((logo) => ({
    ...logo,
    alt: localizeLogoAlt(logo.alt, language),
  }));
  if (logos.length === 0) return null;

  // Ensure each half of the seamless track fills ultrawide screens without repeating needlessly
  const minPerHalf = 9;
  const repeatCount = Math.max(1, Math.ceil(minPerHalf / logos.length));
  const halfTrack: LogoAsset[] = [];
  for (let i = 0; i < repeatCount; i += 1) {
    halfTrack.push(...logos);
  }

  return (
    <section
      aria-labelledby="heading-responden"
      className="w-full overflow-x-clip py-8 sm:py-10"
    >
      <h2
        id="heading-responden"
        className="mb-4 px-4 text-center text-base font-bold tracking-[0.08em] sm:text-lg text-selat-muted uppercase sm:mb-6"
      >
        {language === "en" ? "Our Respondents" : "Responden Kami"}
      </h2>
      <div
        className="selat-marquee-group relative mx-auto max-w-[1440px] overflow-hidden py-3"
        style={{
          WebkitMaskImage:
            "linear-gradient(to right, transparent 0%, black 10%, black 90%, transparent 100%)",
          maskImage:
            "linear-gradient(to right, transparent 0%, black 10%, black 90%, transparent 100%)",
        }}
      >
        <div className="selat-marquee-track items-center">
          {[0, 1].map((copyIdx) => (
            <div
              key={copyIdx}
              aria-hidden={copyIdx === 1}
              className="flex shrink-0 items-center gap-12 pr-12 sm:gap-16 sm:pr-16 lg:gap-20 lg:pr-20"
            >
              {halfTrack.map((logo, idx) => (
                <div
                  key={`${copyIdx}-${logo.src}-${idx}`}
                  className="flex h-14 shrink-0 items-center justify-center sm:h-16"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logo.src}
                    alt={copyIdx === 0 ? logo.alt : ""}
                    width={logo.isWide ? 220 : 64}
                    height={logo.isWide ? 48 : 64}
                    loading="lazy"
                    decoding="async"
                    className={
                      logo.isWide
                        ? "h-9 w-auto max-w-[190px] object-contain opacity-90 transition-[opacity,transform] duration-300 ease-out select-none hover:scale-105 hover:opacity-100 sm:h-11 sm:max-w-[230px]"
                        : "h-12 w-auto max-w-[140px] object-contain opacity-90 transition-[opacity,transform] duration-300 ease-out select-none hover:scale-105 hover:opacity-100 sm:h-16 sm:max-w-[164px]"
                    }
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
