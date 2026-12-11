"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { CompareTray } from "@/components/compare-tray";
import { LoginGateScreen, LoginPromptDialog } from "@/components/login-gate";
import { StudentNavbar } from "@/components/navbar";
import { SelyWelcomeOverlay } from "@/components/sely-welcome";
import { useSelat } from "@/context/selat-context";
import { cn } from "@/lib/utils";

export function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isHydrated, session, compareIds } = useSelat();

  if (pathname?.startsWith("/admin")) {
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
            Menyiapkan Portal Ruang Belajar SELAT...
          </p>
        </div>
      </div>
    );
  }

  if (session.mode === "unauthenticated") {
    return <LoginGateScreen />;
  }

  const hasCompareBar = compareIds.length > 0;

  return (
    <div className="flex min-h-screen flex-col">
      <StudentNavbar />
      <main
        className={cn(
          "flex-1",
          hasCompareBar ? "pb-44 md:pb-28" : "pb-24 md:pb-16"
        )}
      >
        {children}
      </main>
      <CompareTray />
      <SelyWelcomeOverlay />
      <LoginPromptDialog />
    </div>
  );
}
