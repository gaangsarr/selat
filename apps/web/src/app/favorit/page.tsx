"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { LogIn } from "lucide-react";
import { RoomCard } from "@/components/room-card";
import { useSelat } from "@/context/selat-context";

export default function FavoritesPage() {
  const { rooms, session, favoriteIds, openLoginGate } = useSelat();

  const favoriteRooms = favoriteIds
    .map((id) => rooms.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  return (
    <div className="mx-auto max-w-[1320px] px-4 pt-6 sm:px-6 sm:pt-8">
      {/* Header verbatim from Figma DT-05 (#443:4917 / #443:4918) */}
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-selat-navy sm:text-[28px]">
          Ruang favorit
        </h1>
        <p className="mt-1 text-sm font-medium text-selat-muted">
          Kondisi terkini ruang yang kamu simpan.
        </p>
      </div>

      {session.mode !== "student" ? (
        <section className="selat-card mx-auto mt-8 flex max-w-lg flex-col items-center rounded-3xl p-8 text-center">
          <Image
            src="/brand/sely-senyum.svg"
            alt="Maskot Sely mengajak masuk akun kampus"
            width={116}
            height={127}
          />
          <h2 className="mt-3 text-lg font-extrabold text-selat-navy">
            Simpan ruang andalanmu dengan akun kampus
          </h2>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">
            Masuk menggunakan email kampus agar daftar ruang favoritmu tersimpan
            dan langsung terlihat setiap membuka SELAT.
          </p>
          <button
            type="button"
            onClick={() =>
              openLoginGate(
                "Masuk dengan email kampus untuk mengakses dan menyimpan ruang favorit."
              )
            }
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <LogIn className="h-4 w-4" aria-hidden />
            <span>Masuk dengan Email Kampus</span>
          </button>
        </section>
      ) : favoriteRooms.length === 0 ? (
        <section className="selat-card mx-auto mt-8 flex max-w-lg flex-col items-center rounded-3xl p-8 text-center">
          <Image
            src="/brand/sely-diam.svg"
            alt="Maskot Sely menunggu ruang favorit"
            width={116}
            height={125}
          />
          <h2 className="mt-3 text-lg font-extrabold text-selat-navy">
            Belum ada ruang favorit tersimpan
          </h2>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">
            Tekan ikon markah pada kartu ruang atau halaman detail untuk
            memantau ruang belajar langgananmu di sini.
          </p>
          <Link
            href="/"
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            Buka beranda
          </Link>
        </section>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {favoriteRooms.map((room) => (
            <RoomCard key={room.id} room={room} />
          ))}

          {/* Dashed "Tambah ruang lain" card matching Figma DT-05 (#443:4922) */}
          <Link
            href="/"
            className="flex min-h-[210px] flex-col items-center justify-center gap-2 rounded-[20px] border border-dashed border-[#8CC9EE] bg-white/60 p-6 text-center transition-colors hover:bg-[#F1F8FD]"
          >
            <Image
              src="/brand/sely-diam.svg"
              alt="Maskot Sely"
              width={92}
              height={100}
            />
            <span className="text-[15px] font-semibold text-selat-muted">
              Tambah ruang lain
            </span>
            <span className="text-[13px] font-semibold text-selat-link underline underline-offset-4">
              Buka beranda
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
