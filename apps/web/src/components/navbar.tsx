"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  Building2,
  ChevronDown,
  Columns2,
  LogIn,
  LogOut,
  Menu,
  X,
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
  const clampedTarget = Math.max(0, targetY);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo({
      top: clampedTarget,
      behavior: "instant" as ScrollBehavior,
    });
    return;
  }

  const startY = window.scrollY;
  const distance = clampedTarget - startY;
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
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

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

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsMobileMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    mediaQuery.addEventListener("change", handleViewportChange);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      mediaQuery.removeEventListener("change", handleViewportChange);
    };
  }, [isMobileMenuOpen]);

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
    setIsMobileMenuOpen(false);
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
          isScrolled
            ? "top-3 px-2.5 sm:top-4 sm:px-5 md:top-5 md:px-6"
            : "top-0 px-0"
        )}
      >
        <div
          className={cn(
            "relative flex h-14 w-full items-center justify-between gap-2 backdrop-blur-md transition-[max-width,border-radius,padding,box-shadow,background-color] duration-500 ease-in-out md:h-16 md:gap-3",
            isScrolled
              ? "max-w-[1320px] rounded-2xl border border-white/90 bg-white/90 px-3 shadow-[0_10px_28px_-10px_rgba(30,43,79,0.14)] md:px-5"
              : "max-w-full rounded-none border-b border-white/70 bg-white/82 px-3.5 shadow-2xs sm:px-6 md:px-8"
          )}
        >
          {/* Brand Lockup */}
          <Link
            href={isStudent ? `/kampus/${preferredCampusSlug}` : "/"}
            onClick={() => setIsMobileMenuOpen(false)}
            className="flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl pr-1 transition-opacity hover:opacity-90 md:max-w-[190px] md:gap-2.5 md:px-1 lg:max-w-none lg:gap-3"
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
              <span className="block text-sm leading-tight font-extrabold tracking-tight text-selat-navy md:text-base">
                SELAT
              </span>
              <p className="truncate text-[10px] leading-tight font-medium tracking-[-0.01em] text-selat-muted sm:text-xs sm:tracking-normal">
                {campusInfo
                  ? campusInfo.fullName
                  : tr(
                      "Platform Okupansi Ruang Kampus",
                      "Campus Study Space Occupancy"
                    )}
              </p>
            </div>
          </Link>

          {/* Center Navigation Links (Tablet & Desktop >= 768px) */}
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
              className="hidden items-center gap-0.5 md:flex lg:absolute lg:left-1/2 lg:-translate-x-1/2 lg:gap-2"
            >
              {GUEST_NAV_ITEMS.map(({ href, sectionId, label }) => (
                <Link
                  key={sectionId}
                  href={href}
                  onClick={(e) => handleGuestNavClick(e, sectionId)}
                  className="inline-flex min-h-[44px] items-center rounded-[14px] px-2.5 py-2 text-xs font-semibold whitespace-nowrap text-selat-muted transition-colors hover:bg-[#F1F8FD] hover:text-[#0A699E] lg:px-3.5 lg:text-sm"
                >
                  {label[language]}
                </Link>
              ))}
            </nav>
          )}

          {/* Account Actions (Tablet & Desktop >= 768px) */}
          <div className="hidden shrink-0 items-center gap-2 md:flex lg:gap-3">
            <LanguageSwitcher />
            {isStudent ? (
              <>
                <div className="flex items-center gap-2.5">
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
                  className="h-6 w-px bg-selat-border"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[14px] border border-selat-border bg-[#F7FBFE] px-3.5 text-xs font-semibold text-selat-navy transition-colors hover:bg-[#EBF6FD]"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tr("Keluar", "Sign out")}</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-1.5 lg:gap-2">
                <Link
                  href="/masuk?tab=masuk"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[14px] border border-selat-border bg-[#F7FBFE] px-3 py-2 text-xs font-semibold text-selat-navy transition-colors hover:bg-[#EBF6FD] lg:px-3.5"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr("Masuk", "Sign in")}</span>
                </Link>
                <Link
                  href="/masuk?tab=daftar"
                  className="selat-btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-xs font-semibold transition-all lg:px-4"
                >
                  <span>{tr("Daftar", "Sign up")}</span>
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Actions: Profile Avatar (student) or Masuk + Hamburger (guest) (< 768px) */}
          <div className="flex shrink-0 items-center gap-1.5 md:hidden">
            {isStudent ? (
              <button
                ref={menuButtonRef}
                type="button"
                aria-expanded={isMobileMenuOpen}
                aria-controls="selat-mobile-nav-sheet"
                aria-label={
                  isMobileMenuOpen
                    ? tr("Tutup menu akun", "Close account menu")
                    : tr("Buka menu akun", "Open account menu")
                }
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                className={cn(
                  "inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1 rounded-full border py-1 pr-2 pl-1.5 transition-colors active:scale-[0.98]",
                  isMobileMenuOpen
                    ? "border-[#8CC9EE] bg-[#DDF3FD] text-[#0A699E]"
                    : "border-selat-border bg-[#F7FBFE] text-selat-navy hover:bg-[#EBF6FD]"
                )}
              >
                <span
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold transition-colors",
                    isMobileMenuOpen
                      ? "bg-[#0C7BB8] text-white"
                      : "bg-[#DDF3FD] text-[#0A699E]"
                  )}
                  aria-hidden="true"
                >
                  {(session.displayName || "M").slice(0, 1).toUpperCase()}
                </span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 text-selat-muted transition-transform duration-200",
                    isMobileMenuOpen && "rotate-180 text-[#0A699E]"
                  )}
                  aria-hidden="true"
                />
              </button>
            ) : (
              <>
                <Link
                  href="/masuk?tab=masuk"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.98]"
                >
                  <span>{tr("Masuk", "Sign in")}</span>
                </Link>
                <button
                  ref={menuButtonRef}
                  type="button"
                  aria-expanded={isMobileMenuOpen}
                  aria-controls="selat-mobile-nav-sheet"
                  aria-label={
                    isMobileMenuOpen
                      ? tr("Tutup menu navigasi", "Close navigation menu")
                      : tr("Buka menu navigasi", "Open navigation menu")
                  }
                  onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                  className={cn(
                    "inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors active:scale-[0.98]",
                    isMobileMenuOpen
                      ? "border-[#8CC9EE] bg-[#DDF3FD] text-[#0A699E]"
                      : "border-selat-border bg-[#F7FBFE] text-selat-navy hover:bg-[#EBF6FD]"
                  )}
                >
                  {isMobileMenuOpen ? (
                    <X className="h-5 w-5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Floating Dropdown Sheet (< 768px) */}
      {isMobileMenuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setIsMobileMenuOpen(false)}
            className="fixed inset-0 z-40 bg-[#1E2B4F]/25 md:hidden"
          />
          <div
            id="selat-mobile-nav-sheet"
            className={cn(
              "selat-animate-popover fixed right-2.5 left-2.5 z-50 max-h-[calc(100dvh-5.75rem)] overflow-y-auto rounded-[20px] border border-[#BFE6FA] bg-white/98 p-4 shadow-[0_18px_40px_-14px_rgba(30,43,79,0.22)] sm:right-5 sm:left-5 md:hidden",
              isScrolled ? "top-[76px]" : "top-[64px]"
            )}
          >
            {isStudent ? (
              <div className="flex flex-col">
                <div className="flex items-center gap-3 rounded-2xl bg-[#F7FBFE] px-3.5 py-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DDF3FD] text-sm font-extrabold text-[#0A699E]"
                    aria-hidden="true"
                  >
                    {(session.displayName || "M").slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-selat-navy">
                      {session.displayName}
                    </p>
                    <p className="truncate text-xs font-medium text-selat-muted">
                      {session.email}
                    </p>
                    {campusInfo && (
                      <p className="mt-0.5 truncate text-xs font-semibold text-[#146343]">
                        {campusInfo.fullName}
                      </p>
                    )}
                  </div>
                </div>

                <div className="my-3.5 border-t border-[#E1F0FA]" />

                <div className="flex items-center justify-between gap-3 px-1">
                  <span className="text-sm font-semibold text-selat-muted">
                    {tr("Bahasa", "Language")}
                  </span>
                  <LanguageSwitcher size="touch" />
                </div>

                <div className="my-3.5 border-t border-[#E1F0FA]" />

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    void signOut();
                  }}
                  className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#F5C2C7] bg-[#FDECEC] px-4 py-2.5 text-sm font-semibold text-[#B4232E] transition-colors hover:bg-[#FADADA] active:bg-[#F7C6C9]"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{tr("Keluar dari akun", "Sign out")}</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col">
                <nav
                  aria-label={tr("Navigasi seluler", "Mobile navigation")}
                  className="flex flex-col gap-1"
                >
                  {GUEST_NAV_ITEMS.map(({ href, sectionId, label }) => (
                    <Link
                      key={sectionId}
                      href={href}
                      onClick={(e) => handleGuestNavClick(e, sectionId)}
                      className="flex min-h-[44px] items-center rounded-xl px-3.5 py-2.5 text-sm font-semibold text-selat-navy transition-colors hover:bg-[#F1F8FD] hover:text-[#0A699E] active:bg-[#DDF3FD]"
                    >
                      {label[language]}
                    </Link>
                  ))}
                </nav>

                <div className="my-3.5 border-t border-[#E1F0FA]" />

                <div className="flex items-center justify-between gap-3 px-1">
                  <span className="text-sm font-semibold text-selat-muted">
                    {tr("Bahasa", "Language")}
                  </span>
                  <LanguageSwitcher size="touch" />
                </div>

                <div className="my-3.5 border-t border-[#E1F0FA]" />

                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/masuk?tab=masuk"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-selat-border bg-[#F7FBFE] px-3 py-2.5 text-sm font-semibold text-selat-navy transition-colors hover:bg-[#EBF6FD] active:bg-[#DDF3FD]"
                  >
                    <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{tr("Masuk", "Sign in")}</span>
                  </Link>
                  <Link
                    href="/masuk?tab=daftar"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all active:scale-[0.98]"
                  >
                    <span>{tr("Daftar", "Sign up")}</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </>
      )}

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
