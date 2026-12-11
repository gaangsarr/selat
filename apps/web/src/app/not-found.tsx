import Image from "next/image";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 py-12 text-center">
      <div className="selat-card flex w-full flex-col items-center rounded-3xl p-8">
        <Image
          src="/brand/sely-kedip.svg"
          alt="Maskot Sely mencari halaman"
          width={116}
          height={125}
        />
        <h1 className="mt-3 text-xl font-extrabold text-selat-navy">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-1.5 text-sm font-medium text-selat-muted">
          Alamat yang kamu buka tidak tersedia atau sudah dipindahkan.
        </p>
        <Link
          href="/"
          className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          Kembali ke Beranda
        </Link>
      </div>
    </div>
  );
}
