"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  Columns2,
  Home,
  LogIn,
  LogOut,
} from "lucide-react";
import { useSelat } from "@/context/selat-context";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  badgeCount?: number;
}

function detectCampusFromEmail(
  email: string | null
): { fullName: string; shortName: string } | null {
  if (!email) return null;
  const domain = email.trim().toLowerCase().split("@")[1] || "";
  if (!domain) return null;

  if (domain === "ui.ac.id" || domain.endsWith(".ui.ac.id")) {
    return { fullName: "Universitas Indonesia", shortName: "UI" };
  }
  if (domain === "itpln.ac.id" || domain.endsWith(".itpln.ac.id")) {
    return { fullName: "Institut Teknologi PLN", shortName: "ITPLN" };
  }
  if (domain === "ipb.ac.id" || domain.endsWith(".ipb.ac.id")) {
    return { fullName: "IPB University", shortName: "IPB" };
  }
  if (
    domain === "itb.ac.id" ||
    domain.endsWith(".itb.ac.id") ||
    domain === "sbm-itb.id"
  ) {
    return { fullName: "Institut Teknologi Bandung", shortName: "ITB" };
  }
  if (domain === "ugm.ac.id" || domain.endsWith(".ugm.ac.id")) {
    return { fullName: "Universitas Gadjah Mada", shortName: "UGM" };
  }
  if (domain === "its.ac.id" || domain.endsWith(".its.ac.id")) {
    return { fullName: "Institut Teknologi Sepuluh Nopember", shortName: "ITS" };
  }
  if (domain.endsWith(".ac.id")) {
    const parts = domain.replace(/\.ac\.id$/, "").split(".");
    const root = parts[parts.length - 1] || "";
    if (root) {
      const upper = root.toUpperCase();
      return { fullName: `Kampus ${upper}`, shortName: upper };
    }
  }
  return null;
}

export function StudentNavbar() {
  const pathname = usePathname();
  const {
    session,
    compareIds,
    favoriteIds,
    signOut,
  } = useSelat();

  const isStudent = session.mode === "student";
  const campusInfo = isStudent ? detectCampusFromEmail(session.email) : null;

  const navItems: NavItem[] = [
    {
      href: "/",
      label: "Beranda",
      Icon: Home,
    },
    {
      href: isStudent ? "/favorit" : "/masuk?next=/favorit",
      label: "Favorit",
      Icon: Bookmark,
      badgeCount:
        isStudent && favoriteIds.length > 0 ? favoriteIds.length : undefined,
    },
    {
      href: isStudent ? "/bandingkan" : "/masuk?next=/bandingkan",
      label: "Bandingkan",
      Icon: Columns2,
      badgeCount:
        isStudent && compareIds.length > 0 ? compareIds.length : undefined,
    },
  ];

  function isActiveRoute(href: string): boolean {
    if (href.startsWith("/masuk")) return false;
    if (href === "/") {
      return pathname === "/" || pathname.startsWith("/ruang/");
    }
    return pathname.startsWith(href);
  }

  return (
    <>
      {/* Desktop Floating Pill Navbar (>= 768px) */}
      <header className="sticky top-0 z-30 hidden w-full px-6 pt-4 md:block">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between rounded-2xl border border-white/85 bg-white/88 px-4 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.08)] backdrop-blur-md">
          {/* Brand Lockup */}
          <Link
            href="/"
            className="flex items-center gap-3 rounded-xl px-1.5 py-1 transition-opacity hover:opacity-90"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF6FD]">
              <Image
                src="/brand/selat-logo-mark.svg"
                alt="Logo SELAT"
                width={28}
                height={17}
                priority
              />
            </div>
            <div>
              <span className="block text-base font-extrabold tracking-tight text-selat-navy">
                SELAT
              </span>
              {campusInfo && (
                <p className="text-xs font-medium text-selat-muted">
                  {campusInfo.fullName}
                </p>
              )}
            </div>
          </Link>

          {/* Center Navigation Links */}
          <nav aria-label="Navigasi utama" className="flex items-center gap-1.5">
            {navItems.map(({ href, label, Icon, badgeCount }) => {
              const active = isActiveRoute(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-[42px] items-center gap-2 rounded-[14px] px-4 py-2 text-sm font-semibold transition-colors",
                    active
                      ? "bg-[#DDF3FD] text-[#0A699E] shadow-2xs"
                      : "text-selat-muted hover:bg-[#F1F8FD] hover:text-selat-navy"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  <span>{label}</span>
                  {badgeCount !== undefined && (
                    <span
                      className={cn(
                        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold",
                        active
                          ? "bg-[#0C7BB8] text-white"
                          : "bg-[#E4F0FA] text-selat-navy"
                      )}
                    >
                      {badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Account Actions */}
          <div className="flex items-center gap-3">
            {session.mode === "student" ? (
              <>
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DDF3FD] text-xs font-extrabold text-[#0A699E]"
                    aria-hidden="true"
                  >
                    {(session.displayName || "M").slice(0, 1).toUpperCase()}
                  </div>
                  <div className="hidden text-left lg:block">
                    <p className="max-w-[160px] truncate text-xs font-bold text-selat-navy">
                      {session.displayName}
                    </p>
                    <p className="max-w-[180px] truncate text-[11px] font-medium text-selat-muted">
                      {session.email}
                    </p>
                  </div>
                </div>
                <div className="h-6 w-px bg-selat-border" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[14px] border border-selat-border bg-[#F7FBFE] px-3.5 py-2 text-xs font-semibold text-selat-navy transition-colors hover:bg-[#EBF6FD]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden />
                  <span>Keluar</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/masuk?tab=masuk"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[14px] border border-selat-border bg-[#F7FBFE] px-4 py-2 text-xs font-semibold text-selat-navy transition-colors hover:bg-[#EBF6FD]"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden />
                  <span>Masuk</span>
                </Link>
                <Link
                  href="/masuk?tab=daftar"
                  className="selat-btn-primary inline-flex min-h-[40px] items-center gap-1.5 rounded-[14px] px-4 py-2 text-xs font-semibold transition-all"
                >
                  <span>Daftar</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Header (< 768px) */}
      <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between border-b border-selat-border/75 bg-white/92 px-4 backdrop-blur-md md:hidden">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF6FD]">
            <Image
              src="/brand/selat-logo-mark.svg"
              alt="Logo SELAT"
              width={24}
              height={14}
              priority
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-extrabold tracking-tight text-selat-navy">
                SELAT
              </span>
              {campusInfo && (
                <span className="rounded-full bg-[#E3F6EE] px-1.5 py-0.5 text-[10px] font-bold text-[#146343]">
                  {campusInfo.shortName}
                </span>
              )}
            </div>
          </div>
        </Link>

        {session.mode === "student" ? (
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-selat-muted hover:bg-selat-input hover:text-selat-navy"
          >
            <span className="max-w-[110px] truncate font-semibold text-selat-navy">
              {session.displayName}
            </span>
            <LogOut className="h-4 w-4 shrink-0" aria-hidden />
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <Link
              href="/masuk?tab=masuk"
              className="inline-flex min-h-[38px] items-center rounded-xl border border-selat-border bg-[#F7FBFE] px-3 py-1.5 text-xs font-semibold text-selat-navy"
            >
              Masuk
            </Link>
            <Link
              href="/masuk?tab=daftar"
              className="selat-btn-primary inline-flex min-h-[38px] items-center rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Daftar
            </Link>
          </div>
        )}
      </header>

      {/* Mobile Fixed Bottom iOS Tab Bar (< 768px) */}
      <nav
        aria-label="Navigasi bawah seluler"
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-selat-border/85 bg-white/95 px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_-8px_rgba(30,43,79,0.1)] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-1">
          {navItems.map(({ href, label, Icon, badgeCount }) => {
            const active = isActiveRoute(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-semibold transition-colors",
                  active
                    ? "bg-[#EBF6FD] text-[#0A699E]"
                    : "text-selat-muted hover:text-selat-navy"
                )}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" aria-hidden />
                  {badgeCount !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0C7BB8] px-1 text-[10px] font-bold text-white">
                      {badgeCount}
                    </span>
                  )}
                </div>
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
