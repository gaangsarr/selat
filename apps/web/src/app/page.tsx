import Image from "next/image";

export default function HomePage() {
  return (
    <main className="selat-hero-gradient flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-xl rounded-2xl border border-selat-border bg-white/95 p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <Image
            src="/brand/selat-logo-mark.svg"
            alt="Logo SELAT"
            width={40}
            height={24}
            priority
          />
          <div>
            <p className="text-lg font-extrabold tracking-tight text-selat-navy">
              SELAT
            </p>
            <p className="text-xs font-medium text-selat-navy/70">
              Platform Okupansi Ruang Kampus
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center text-center sm:flex-row sm:text-left">
          <div className="flex-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-selat-navy sm:text-3xl">
              Belajar lebih <span className="italic text-selat-blue">tenang</span>{" "}
              di kampus
            </h1>
            <p className="mt-2 text-sm font-medium text-selat-navy/75">
              Fondasi Next.js, Tailwind CSS, token Figma Prototype-V3, dan
              integrasi Supabase untuk SELAT sudah siap dikembangkan.
            </p>
          </div>
          <Image
            src="/brand/sely-mascot.svg"
            alt="Maskot Sely"
            width={136}
            height={148}
            className="mt-6 shrink-0 sm:mt-0 sm:ml-6"
            priority
          />
        </div>
      </div>
    </main>
  );
}
