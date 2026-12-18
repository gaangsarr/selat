"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RoomCard } from "@/components/room-card";
import { useSelat } from "@/context/selat-context";
import { useLanguage } from "@/lib/i18n/language-context";

export default function FavoritesPage() {
  const router = useRouter();
  const {
    rooms,
    userCampus,
    isHydrated,
    session,
    favoriteIds,
    canFavoriteRoom,
  } = useSelat();
  const { tr } = useLanguage();
  const campusPortalHref = `/kampus/${userCampus?.slug || "ui"}`;

  useEffect(() => {
    if (isHydrated && session.mode !== "student") {
      router.replace("/masuk?next=/favorit");
    }
  }, [isHydrated, router, session.mode]);

  if (!isHydrated || session.mode !== "student") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-6">
        <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]" />
      </div>
    );
  }

  const favoriteRooms = favoriteIds
    .map((id) => rooms.find((r) => r.id === id))
    .filter(
      (r): r is NonNullable<typeof r> => r !== undefined && canFavoriteRoom(r)
    );

  return (
    <div className="selat-hero-gradient min-h-[420px] pt-16 md:pt-24">
      <div className="mx-auto max-w-[1320px] px-4 pt-5 sm:px-6 sm:pt-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
          {tr("Ruang favorit", "Saved rooms")}
        </h1>
        <p className="mt-1 text-[13px] leading-relaxed text-selat-muted">
          {tr(
            "Kondisi terkini ruang yang kamu simpan.",
            "Live conditions for the rooms you've saved."
          )}
        </p>
      </div>

      {favoriteRooms.length === 0 ? (
        <section className="selat-card mx-auto mt-8 flex max-w-lg flex-col items-center rounded-3xl p-8 text-center">
          <Image
            src="/brand/sely-diam.svg"
            alt={tr("Maskot Sely menunggu ruang favorit", "Sely the mascot waiting for saved rooms")}
            width={116}
            height={125}
          />
          <h2 className="mt-3 text-lg font-bold text-selat-navy">
            {tr("Belum ada ruang favorit tersimpan", "No saved rooms yet")}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-selat-muted">
            {tr(
              "Tekan ikon markah pada kartu ruang atau halaman detail untuk memantau ruang belajar langgananmu di sini.",
              "Tap the bookmark icon on a room card or detail page to keep an eye on your go-to study spots here."
            )}
          </p>
          <Link
            href={campusPortalHref}
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            {tr("Lihat daftar ruang", "Browse rooms")}
          </Link>
        </section>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {favoriteRooms.map((room) => (
            <RoomCard key={room.id} room={room} />
          ))}

          {/* Dashed "Tambah ruang lain" card matching Figma DT-05 (#443:4922) */}
          <Link
            href={campusPortalHref}
            className="flex min-h-[210px] flex-col items-center justify-center gap-2 rounded-[20px] border border-dashed border-[#8CC9EE] bg-white/60 p-6 text-center transition-colors hover:bg-[#F1F8FD]"
          >
            <Image
              src="/brand/sely-diam.svg"
              alt={tr("Maskot Sely", "Sely the mascot")}
              width={92}
              height={100}
            />
            <span className="text-[15px] font-semibold text-selat-muted">
              {tr("Tambah ruang lain", "Add another room")}
            </span>
            <span className="text-[13px] font-semibold text-selat-link underline underline-offset-4">
              {tr("Lihat daftar ruang", "Browse rooms")}
            </span>
          </Link>
        </div>
      )}
      </div>
    </div>
  );
}
