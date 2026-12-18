"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { CompareTray } from "@/components/compare-tray";
import { StudentNavbar } from "@/components/navbar";
import { SelyWelcomeOverlay } from "@/components/sely-welcome";
import { useSelat } from "@/context/selat-context";
import { useLanguage } from "@/lib/i18n/language-context";
import { cn } from "@/lib/utils";

export function PortalShell({
  children,
  isOperatorHost = false,
}: {
  children: React.ReactNode;
  isOperatorHost?: boolean;
}) {
  const pathname = usePathname();
  const { isHydrated, session, rooms, compareIds, canCompareRoom } = useSelat();
  const { tr } = useLanguage();

  if (
    isOperatorHost ||
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/masuk") ||
    pathname?.startsWith("/reset-password")
  ) {
    return <>{children}</>;
  }

  if (!isHydrated) {
    return (
      <div className="selat-hero-gradient flex min-h-screen items-center justify-center px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div
            className="h-9 w-9 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-selat-muted">
            {tr(
              "Menyiapkan Portal Ruang Belajar SELAT...",
              "Getting the SELAT study space portal ready..."
            )}
          </p>
        </div>
      </div>
    );
  }

  const isStudent = session.mode === "student";
  const hasCompareBar =
    isStudent &&
    compareIds.some((id) => {
      const found = rooms.find((r) => r.id === id);
      return found !== undefined && canCompareRoom(found);
    });
  const isLanding = pathname === "/";
  const isRoomDetail = Boolean(pathname?.startsWith("/ruang/"));
  const isFullBleedTop =
    isLanding ||
    Boolean(pathname?.startsWith("/kampus/")) ||
    Boolean(pathname?.startsWith("/favorit")) ||
    Boolean(pathname?.startsWith("/bandingkan"));

  return (
    <div className="flex min-h-screen flex-col">
      <StudentNavbar />
      <main
        className={cn(
          "flex-1",
          !isFullBleedTop && "pt-16 md:pt-20",
          hasCompareBar
            ? "pb-44 md:pb-24"
            : isLanding
              ? isStudent
                ? "pb-20 md:pb-0"
                : "pb-0"
              : isRoomDetail
                ? isStudent
                  ? "pb-24 md:pb-6"
                  : "pb-10 md:pb-6"
                : isStudent
                  ? "pb-24 md:pb-16"
                  : "pb-12 md:pb-16"
        )}
      >
        {children}
      </main>
      {session.mode === "student" && <CompareTray />}
      <SelyWelcomeOverlay />
    </div>
  );
}
