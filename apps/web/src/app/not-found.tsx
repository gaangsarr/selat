import Image from "next/image";
import Link from "next/link";
import { pick } from "@/lib/i18n/config";
import { getServerLanguage } from "@/lib/i18n/server";

export default async function NotFound() {
  const language = await getServerLanguage();
  const tr = (id: string, en: string) => pick(language, id, en);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 py-12 text-center">
      <div className="selat-card flex w-full flex-col items-center rounded-3xl p-8">
        <Image
          src="/brand/sely-kedip.svg"
          alt={tr("Maskot Sely mencari halaman", "Sely the mascot looking for the page")}
          width={116}
          height={125}
        />
        <h1 className="mt-3 text-lg font-bold text-selat-navy">
          {tr("Halaman tidak ditemukan", "Page not found")}
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-selat-muted">
          {tr(
            "Alamat yang kamu buka tidak tersedia atau sudah dipindahkan.",
            "The page you're looking for doesn't exist or has been moved."
          )}
        </p>
        <Link
          href="/"
          className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          {tr("Kembali ke Beranda", "Back to home")}
        </Link>
      </div>
    </div>
  );
}
