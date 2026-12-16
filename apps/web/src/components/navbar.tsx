"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  Building2,
  Columns2,
  LogIn,
  LogOut,
} from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useSelat } from "@/context/selat-context";
import type { Language } from "@/lib/i18n/config";
import { useLanguage } from "@/lib/i18n/language-context";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  badgeCount?: number;
  matchKey: "campus" | "favorit" | "bandingkan";
}

function detectCampusFromEmail(
  email: string | null,
  language: Language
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
    domain === "sbm-itb.ac.id"
  ) {
    return { fullName: "Institut Teknologi Bandung", shortName: "ITB" };
  }
  if (domain.endsWith(".ac.id")) {
    const parts = domain.replace(/\.ac\.id$/, "").split(".");
    const root = parts[parts.length - 1] || "";
    if (root) {
      const upper = root.toUpperCase();
      return {
        fullName: language === "en" ? `${upper} Campus` : `Kampus ${upper}`,
        shortName: upper,
      };
    }
  }
  return null;
}

const GUEST_NAV_ITEMS = [
  {
    href: "/#cari-kampus",
    sectionId: "cari-kampus",
    label: { id: "Beranda", en: "Home" },
  },
  {
    href: "/#fitur-selat",
    sectionId: "fitur-selat",
    label: { id: "Fitur", en: "Features" },
  },
  {
    href: "/#privasi-teknologi",
    sectionId: "privasi-teknologi",
    label: { id: "Privasi & ROI", en: "Privacy & ROI" },
  },
] as const;

function smoothScrollToY(targetY: number) {
  if (typeof window === "undefined") return;
  const startY = window.scrollY;
  const distance = Math.max(0, targetY) - startY;
  if (Math.abs(distance) < 4) return;

  const durationMs = 520;
  const startTime = performance.now();

  const step = (now: number) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    window.scrollTo({
      top: startY + distance * eased,
      behavior: "instant" as ScrollBehavior,
    });
    if (progress < 1) {
      window.requestAnimationFrame(step);
    }
  };

  window.requestAnimationFrame(step);
}

export function StudentNavbar() {
  const pathname = usePathname();
  const {
    rooms,
    session,
    userCampus,
    compareIds,
    canCompareRoom,
    favoriteIds,
    canFavoriteRoom,
    signOut,
  } = useSelat();
  const { language, tr } = useLanguage();
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 20) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const isStudent = session.mode === "student";
  const campusInfo = isStudent ? detectCampusFromEmail(session.email, language) : null;

  const routeCampusSlug = pathname?.startsWith("/kampus/")
    ? pathname.split("/")[2] || null
    : null;
  const emailCampusSlug = campusInfo
    ? campusInfo.shortName.toLowerCase()
    : null;
  const preferredCampusSlug =
    userCampus?.slug || emailCampusSlug || routeCampusSlug || "ui";

  const ownCampusFavoriteCount = isStudent
    ? favoriteIds.filter((id) => {
        const found = rooms.find((r) => r.id === id);
        return found !== undefined && canFavoriteRoom(found);
      }).length
    : 0;

  const ownCampusCompareCount = isStudent
    ? compareIds.filter((id) => {
        const found = rooms.find((r) => r.id === id);
        return found !== undefined && canCompareRoom(found);
      }).length
    : 0;

  const navItems: NavItem[] = [
    {
      href: `/kampus/${preferredCampusSlug}`,
      label: tr("Ruang", "Rooms"),
      Icon: Building2,
      matchKey: "campus",
    },
    {
      href: isStudent ? "/favorit" : "/masuk?next=/favorit",
      label: tr("Favorit", "Saved"),
      Icon: Bookmark,
      badgeCount:
        ownCampusFavoriteCount > 0 ? ownCampusFavoriteCount : undefined,
      matchKey: "favorit",
    },
    {
      href: isStudent ? "/bandingkan" : "/masuk?next=/bandingkan",
      label: tr("Bandingkan", "Compare"),
      Icon: Columns2,
      badgeCount:
        ownCampusCompareCount > 0 ? ownCampusCompareCount : undefined,
      matchKey: "bandingkan",
    },
  ];

  function isActiveRoute(matchKey: NavItem["matchKey"]): boolean {
    if (matchKey === "campus") {
      return (
        Boolean(pathname?.startsWith("/kampus/")) ||
        Boolean(pathname?.startsWith("/ruang/"))
      );
    }
    if (matchKey === "favorit") return Boolean(pathname?.startsWith("/favorit"));
    return Boolean(pathname?.startsWith("/bandingkan"));
  }

  function handleGuestNavClick(
    e: React.MouseEvent<HTMLAnchorElement>,
    sectionId: string
  ) {
    if (pathname !== "/") return;
    e.preventDefault();
    if (sectionId === "cari-kampus") {
      smoothScrollToY(0);
      return;
    }
    const target = document.getElementById(sectionId);
    if (!target) return;
    const top = target.getBoundingClientRect().top + window.scrollY - 72;
    smoothScrollToY(top);
  }

  return (
    <>
      <header
        className={cn(
          "fixed left-0 z-50 flex w-full justify-center transition-[top,padding] duration-500 ease-in-out",
          isScrolled ? "top-3 px-3 sm:top-4 sm:px-5 md:top-5 md:px-6" : "top-0 px-0"
        )}
      >
        <div
          className={cn(
            "relative flex h-14 w-full items-center justify-between gap-2 backdrop-blur-md transition-[max-width,border-radius,padding,box-shadow,background-color] duration-500 ease-in-out md:h-16 md:gap-3",
            isScrolled
              ? "max-w-[1320px] rounded-2xl border border-white/90 bg-white/90 px-3 shadow-[0_10px_28px_-10px_rgba(30,43,79,0.14)] md:px-5"
              : "max-w-full rounded-none border-b border-white/70 bg-white/82 px-4 shadow-2xs sm:px-6 md:px-8"
          )}
        >
          {/* Brand Lockup */}
          <Link
            href={isStudent ? `/kampus/${preferredCampusSlug}` : "/"}
            className="flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl pr-1 transition-opacity hover:opacity-90 md:gap-3 md:px-1"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EBF6FD] md:h-10 md:w-10 md:rounded-xl">
              <Image
                src="/brand/selat-logo-mark.svg"
                alt={tr("Logo SELAT", "SELAT logo")}
                width={28}
                height={17}
                priority
                className="h-auto w-6 md:w-7"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="block text-sm leading-tight font-extrabold tracking-tight text-selat-navy md:text-base">
                  SELAT
                </span>
                {campusInfo && (
                  <span className="rounded-full bg-[#E3F6EE] px-1.5 py-0.5 text-[10px] font-bold text-[#146343] md:hidden">
                    {campusInfo.shortName}
                  </span>
                )}
              </div>
              <p className="truncate text-[10px] leading-tight font-medium text-selat-muted sm:text-xs">
                {campusInfo
                  ? campusInfo.fullName
                  : tr(
                      "Platform Okupansi Ruang Kampus",
                      "Campus Study Space Occupancy"
                    )}
              </p>
            </div>
          </Link>

          {/* Center Navigation Links (Desktop >= 768px) */}
          {isStudent ? (
            <nav
              aria-label={tr("Navigasi utama", "Main navigation")}
              className="hidden items-center gap-1 md:flex lg:gap-1.5"
            >
              {navItems.map(({ href, label, Icon, badgeCount, matchKey }) => {
                const active = isActiveRoute(matchKey);
                return (
                  <Link
                    key={matchKey}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-[44px] items-center gap-2 rounded-[14px] px-3 py-2 text-xs font-semibold transition-colors lg:px-4 lg:text-sm",
                      active
                        ? "bg-[#DDF3FD] text-[#0A699E] shadow-2xs"
                        : "text-selat-muted hover:bg-[#F1F8FD] hover:text-selat-navy"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span className="whitespace-nowrap">{label}</span>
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
          ) : (
            <nav
              aria-label={tr("Navigasi landing page", "Landing page navigation")}
              className="hidden items-center gap-1 md:absolute md:left-1/2 md:flex md:-translate-x-1/2 lg:gap-2"
            >
              {GUEST_NAV_ITEMS.map(({ href, sectionId, label }) => (
                <Link
                  key={sectionId}
                  href={href}
                  onClick={(e) => handleGuestNavClick(e, sectionId)}
                  className="inline-flex min-h-[44px] items-center rounded-[14px] px-3.5 py-2 text-sm font-semibold whitespace-nowrap text-selat-muted transition-colors hover:bg-[#F1F8FD] hover:text-[#0A699E]"
                >
                  {label[language]}
                </Link>
              ))}
            </nav>
          )}

          {/* Account Actions */}
          <div className="flex shrink-0 items-center gap-1.5 md:gap-2 lg:gap-3">
            <LanguageSwitcher showIcon={false} className="md:hidden" />
            <LanguageSwitcher className="hidden md:inline-flex" />
            {isStudent ? (
              <>
                <div className="hidden items-center gap-2.5 md:flex">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DDF3FD] text-xs font-extrabold text-[#0A699E]"
                    aria-hidden="true"
                  >
                    {(session.displayName || "M").slice(0, 1).toUpperCase()}
                  </div>
                  <div className="hidden text-left lg:block">
                    <p className="max-w-[140px] truncate text-xs font-bold text-selat-navy">
                      {session.displayName}
                    </p>
                    <p className="max-w-[160px] truncate text-[11px] font-medium text-selat-muted">
                      {session.email}
                    </p>
                  </div>
                </div>
                <div
                  className="hidden h-6 w-px bg-selat-border md:block"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-selat-muted transition-colors hover:bg-[#EBF6FD] hover:text-selat-navy md:rounded-[14px] md:border md:border-selat-border md:bg-[#F7FBFE] md:px-3.5 md:text-selat-navy"
                >
                  <span className="max-w-[96px] truncate font-semibold text-selat-navy md:hidden">
                    {session.displayName}
                  </span>
                  <LogOut
                    className="h-4 w-4 shrink-0 md:h-3.5 md:w-3.5"
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">{tr("Keluar", "Sign out")}</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-1.5 md:gap-2">
                <Link
                  href="/masuk?tab=masuk"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-selat-border bg-[#F7FBFE] px-3 py-2 text-xs font-semibold text-selat-navy transition-colors hover:bg-[#EBF6FD] md:rounded-[14px] md:px-3.5"
                >
                  <LogIn
                    className="hidden h-3.5 w-3.5 md:inline"
                    aria-hidden="true"
                  />
                  <span>{tr("Masuk", "Sign in")}</span>
                </Link>
                <Link
                  href="/masuk?tab=daftar"
                  className="selat-btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all md:rounded-[14px] md:px-4"
                >
                  <span>{tr("Daftar", "Sign up")}</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Tab Bar (< 768px, only when signed in as student) */}
      {isStudent && (
        <nav
          aria-label={tr("Navigasi bawah seluler", "Mobile bottom navigation")}
          className="fixed right-0 bottom-0 left-0 z-30 border-t border-selat-border/85 bg-white/95 px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_-8px_rgba(30,43,79,0.1)] backdrop-blur-md md:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-3 gap-1">
            {navItems.map(({ href, label, Icon, badgeCount, matchKey }) => {
              const active = isActiveRoute(matchKey);
              return (
                <Link
                  key={matchKey}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[11px] font-semibold transition-colors",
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
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
}
