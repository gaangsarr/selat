"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  Lock,
  LogIn,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { useSelat } from "@/context/selat-context";
import { computeRoomsSummary } from "@/lib/status-engine";
import { doesEmailMatchCampusDomain } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/language-context";

export function HeroCampusFinder() {
  const router = useRouter();
  const {
    campuses,
    faculties,
    rooms,
    session,
    isLoading,
    error,
    refreshRooms,
  } = useSelat();
  const { language, tr } = useLanguage();

  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [selectedCampusSlug, setSelectedCampusSlug] = useState<string | null>(
    null
  );

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const normalizedQuery = query.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!normalizedQuery) {
      return campuses.map((campus) => ({
        campus,
        matchedFaculties: faculties.filter((f) => f.campus_id === campus.id),
      }));
    }

    return campuses
      .map((campus) => {
        const campusFacs = faculties.filter((f) => f.campus_id === campus.id);
        const campusHaystack = [
          campus.name,
          campus.slug,
          campus.email_domain,
          campus.slug === "ui" ? "universitas indonesia depok salemba" : "",
          campus.slug === "ipb" ? "institut pertanian bogor dramaga" : "",
          campus.slug === "itpln" ? "institut teknologi pln jakarta" : "",
        ]
          .join(" ")
          .toLowerCase();

        const campusDirectMatch = campusHaystack.includes(normalizedQuery);
        const matchedFaculties = campusFacs.filter((f) =>
          `${f.name} ${f.short_name} ${f.slug}`
            .toLowerCase()
            .includes(normalizedQuery)
        );

        if (campusDirectMatch) {
          return { campus, matchedFaculties: campusFacs };
        }
        if (matchedFaculties.length > 0) {
          return { campus, matchedFaculties };
        }
        return null;
      })
      .filter(
        (
          item
        ): item is {
          campus: (typeof campuses)[number];
          matchedFaculties: typeof faculties;
        } => Boolean(item)
      );
  }, [campuses, faculties, normalizedQuery]);

  // Show room preview directly when user explicitly selected a campus OR search narrowed to 1 campus
  const activeMatch = useMemo(() => {
    if (selectedCampusSlug) {
      return (
        searchMatches.find((m) => m.campus.slug === selectedCampusSlug) ?? null
      );
    }
    if (normalizedQuery && searchMatches.length === 1) {
      return searchMatches[0];
    }
    return null;
  }, [normalizedQuery, searchMatches, selectedCampusSlug]);

  const previewData = useMemo(() => {
    if (!activeMatch) return null;
    const { campus, matchedFaculties } = activeMatch;
    const campusRooms = rooms.filter((r) => r.campus_id === campus.id);
    const matchedFacultyIds = new Set(matchedFaculties.map((f) => f.id));
    const visibleFacultyIds = new Set(campusRooms.map((r) => r.faculty_id));

    const isVerifiedForCampus =
      session.mode === "student" &&
      !session.isDemoAccount &&
      doesEmailMatchCampusDomain(session.email, campus.email_domain);

    const lockedUnits = matchedFaculties.filter(
      (f) =>
        f.require_campus_login &&
        !isVerifiedForCampus &&
        !visibleFacultyIds.has(f.id)
    );

    const previewRooms = campusRooms.filter((r) =>
      matchedFacultyIds.has(r.faculty_id)
    );
    const summary = computeRoomsSummary(previewRooms);

    const allMatchedLocked =
      matchedFaculties.length > 0 &&
      lockedUnits.length === matchedFaculties.length &&
      previewRooms.length === 0;

    return {
      campus,
      matchedFaculties,
      lockedUnits,
      previewRooms,
      summary,
      isVerifiedForCampus,
      allMatchedLocked,
    };
  }, [activeMatch, rooms, session.email, session.isDemoAccount, session.mode]);

  function scrollSearchIntoView() {
    if (typeof window === "undefined" || !searchBoxRef.current) return;

    // Defer 1 frame so browser's native input-focus scroll never cancels our glide
    window.requestAnimationFrame(() => {
      if (!searchBoxRef.current) return;
      const rect = searchBoxRef.current.getBoundingClientRect();
      const preferredTop = window.innerWidth >= 768 ? 116 : 76;
      if (rect.top <= preferredTop + 16) return;

      const startY = window.scrollY;
      const targetY = Math.max(0, startY + rect.top - preferredTop);
      const distance = targetY - startY;
      if (Math.abs(distance) < 4) return;

      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }

      const durationMs = 460;
      const startTime = performance.now();

      const cancelOnUserScroll = () => {
        if (scrollRafRef.current !== null) {
          window.cancelAnimationFrame(scrollRafRef.current);
          scrollRafRef.current = null;
        }
        window.removeEventListener("wheel", cancelOnUserScroll);
        window.removeEventListener("touchstart", cancelOnUserScroll);
      };

      window.addEventListener("wheel", cancelOnUserScroll, { passive: true });
      window.addEventListener("touchstart", cancelOnUserScroll, { passive: true });

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        // Smooth easeOutCubic curve
        const eased = 1 - Math.pow(1 - progress, 3);
        window.scrollTo({
          top: startY + distance * eased,
          behavior: "instant" as ScrollBehavior,
        });

        if (progress < 1) {
          scrollRafRef.current = window.requestAnimationFrame(step);
        } else {
          scrollRafRef.current = null;
          window.removeEventListener("wheel", cancelOnUserScroll);
          window.removeEventListener("touchstart", cancelOnUserScroll);
        }
      };

      scrollRafRef.current = window.requestAnimationFrame(step);
    });
  }

  function handleSearchOpen() {
    if (!isOpen) {
      setIsOpen(true);
      scrollSearchIntoView();
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    handleSearchOpen();
    if (activeMatch) {
      router.push(`/kampus/${activeMatch.campus.slug}`);
      return;
    }
    if (searchMatches.length === 1) {
      setSelectedCampusSlug(searchMatches[0].campus.slug);
    }
  }

  function handleClear() {
    setQuery("");
    setSelectedCampusSlug(null);
  }

  return (
    <section
      id="cari-kampus"
      aria-labelledby="hero-heading"
      className="relative isolate z-30 flex h-[100dvh] min-h-[560px] flex-col justify-center overflow-visible pt-14 pb-16 md:h-[100dvh] md:min-h-[620px] md:pt-16 md:pb-16"
    >
      {/* Fixed-Height Background Photo Layer (Never Stretches or Shifts on Search) */}
      <div
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden select-none"
        aria-hidden="true"
      >
        <Image
          src="/images/hero-study-chairs.jpg"
          alt=""
          fill
          sizes="100vw"
          unoptimized
          priority
          fetchPriority="high"
          className="object-cover object-center"
        />

        {/* SELAT Sky-Mist Overlay + Seamless Bottom Fade into Canvas (#F7FBFE) */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(212, 235, 252, 0.70) 0%, rgba(221, 243, 253, 0.54) 30%, rgba(232, 246, 254, 0.62) 56%, rgba(247, 251, 254, 0.88) 78%, rgba(247, 251, 254, 0.97) 91%, #F7FBFE 100%)",
          }}
        />

        {/* Soft Center Halo Behind Tagline for Clean Blue Contrast */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 42% at 50% 38%, rgba(247, 251, 254, 0.76) 0%, rgba(235, 247, 254, 0.36) 56%, rgba(235, 247, 254, 0) 100%)",
          }}
        />
      </div>

      <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6">
        {/* Centered Big SELAT Blue Tagline */}
        <div className="selat-animate-hero mx-auto max-w-3xl text-center">
          <h1
            id="hero-heading"
            className="font-sans text-[34px] leading-[1.16] font-semibold tracking-[-0.03em] text-[#0A699E] [text-shadow:0_2px_20px_rgba(247,251,254,0.92)] sm:text-5xl lg:text-[58px]"
          >
            {language === "en" ? (
              <>
                Find a campus study spot
                <br className="hidden sm:inline" /> with{" "}
                <span className="font-bold text-[#1289CC] italic">room</span>{" "}
                to spare
              </>
            ) : (
              <>
                Cari ruang belajar yang
                <br className="hidden sm:inline" /> masih{" "}
                <span className="font-bold text-[#1289CC] italic">lega</span> di
                kampus
              </>
            )}
          </h1>
        </div>

        {/* Floating Campus Search Pill + Attached Overlay Popover */}
        <div
          ref={searchBoxRef}
          className="selat-animate-hero-delay relative mx-auto mt-9 max-w-2xl sm:mt-14"
        >
          {/* Selly mascot gently hovering above the right corner of the search pill */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-3 bottom-[calc(100%-10px)] z-10 hidden select-none sm:block md:right-4"
          >
            <Image
              src="/brand/sely-terbang.svg"
              alt=""
              width={64}
              height={71}
              priority
              className="selat-sely-float h-auto w-[58px] drop-shadow-[0_6px_12px_rgba(10,105,158,0.18)] md:w-[64px]"
            />
          </div>

          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label={tr("Cari kampus kamu", "Find your campus")}
          >
            <label htmlFor="hero-campus-search" className="sr-only">
              {tr("Cari kampus kamu", "Find your campus")}
            </label>
            <div className="flex items-center gap-2 rounded-2xl border border-white/95 bg-white/94 p-2 shadow-[0_16px_40px_-14px_rgba(10,105,158,0.22),0_2px_6px_rgba(30,43,79,0.05)] backdrop-blur-md transition-[border-color,box-shadow,transform] duration-200 focus-within:border-[#0C7BB8] focus-within:ring-2 focus-within:ring-[#0C7BB8]/25 sm:p-2.5">
              <Search
                className="ml-2.5 h-5 w-5 shrink-0 text-selat-subtle"
                aria-hidden="true"
              />
              <input
                id="hero-campus-search"
                type="search"
                value={query}
                onFocus={handleSearchOpen}
                onClick={handleSearchOpen}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedCampusSlug(null);
                  setIsOpen(true);
                }}
                placeholder={tr("Cari kampus kamu...", "Find your campus...")}
                aria-expanded={isOpen}
                aria-controls="hero-campus-popover"
                className="min-h-[44px] w-full bg-transparent px-1 text-base font-medium text-selat-navy placeholder:text-selat-subtle/80 focus:outline-none focus-visible:!outline-none"
              />
              {(query || selectedCampusSlug) && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label={tr("Bersihkan pencarian kampus", "Clear campus search")}
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-subtle transition-colors hover:bg-selat-input hover:text-selat-navy active:scale-95"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="submit"
                className="selat-btn-primary inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-transform active:scale-[0.98]"
              >
                {tr("Cari", "Search")}
              </button>
            </div>
          </form>

          {/* Floating Overlay Dropdown (Does Not Push or Resize Hero Background!) */}
          {isOpen && (
            <div
              id="hero-campus-popover"
              aria-live="polite"
              className="selat-animate-popover absolute top-full right-0 left-0 z-40 mt-2.5 overflow-hidden rounded-3xl border border-[#CBE4F8] bg-white/98 shadow-[0_24px_56px_-18px_rgba(30,43,79,0.22)] backdrop-blur-md"
            >
              {isLoading && campuses.length === 0 ? (
                <div aria-busy="true" className="space-y-2.5 p-5">
                  <div className="h-5 w-48 animate-pulse rounded-lg bg-[#E4F0FA]" />
                  <div className="h-14 animate-pulse rounded-2xl bg-[#F1F8FD]" />
                  <div className="h-14 animate-pulse rounded-2xl bg-[#F1F8FD]" />
                </div>
              ) : error && campuses.length === 0 ? (
                <div
                  role="alert"
                  className="flex flex-col items-center p-6 text-center"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDECEC] text-[#B4232E]">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-sm font-bold text-selat-navy">
                    {tr(
                      "Direktori kampus belum dapat dimuat",
                      "We couldn't load the campus directory"
                    )}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-selat-muted">
                    {error}
                  </p>
                  <button
                    type="button"
                    onClick={() => void refreshRooms()}
                    className="selat-btn-primary mt-3 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>{tr("Muat ulang", "Try again")}</span>
                  </button>
                </div>
              ) : searchMatches.length === 0 ? (
                <div className="p-5 sm:p-6">
                  <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                    <Image
                      src="/brand/sely-kedip.svg"
                      alt={tr("Maskot Selly berkedip", "Sely the mascot winking")}
                      width={74}
                      height={80}
                      className="h-auto w-16 shrink-0 select-none sm:w-[74px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold text-selat-navy">
                        {tr(
                          `Kampus “${query.trim()}” belum terdaftar di SELAT`,
                          `“${query.trim()}” isn't on SELAT yet`
                        )}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted">
                        {tr(
                          "Saat ini tersedia Universitas Indonesia, IPB University, dan Institut Teknologi PLN. Pengelola kampus dapat memasang Edge Agent lokal tanpa server GPU cloud.",
                          "SELAT currently covers Universitas Indonesia, IPB University, and Institut Teknologi PLN. Campus managers can run the Edge Agent locally, with no cloud GPU servers needed."
                        )}
                      </p>
                      <div className="mt-3.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleClear}
                          className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center rounded-xl px-4 py-2 text-xs font-semibold"
                        >
                          {tr("Lihat daftar kampus", "See all campuses")}
                        </button>
                        <a
                          href="#privasi-edge"
                          onClick={() => setIsOpen(false)}
                          className="inline-flex min-h-[44px] items-center rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                        >
                          {tr("Cara pasang Edge Agent", "How to set up the Edge Agent")}
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              ) : previewData ? (
                /* Selected Campus Room List & Privacy Preview */
                <div
                  key={previewData.campus.slug}
                  className="selat-animate-panel p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5F1FA] pb-3">
                    <div className="flex min-w-0 items-center gap-2">
                      {!normalizedQuery && (
                        <button
                          type="button"
                          onClick={() => setSelectedCampusSlug(null)}
                          aria-label={tr("Kembali ke daftar kampus", "Back to campus list")}
                          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-[#F1F8FD] hover:text-selat-navy"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-base font-extrabold text-selat-navy">
                            {previewData.campus.name}
                          </h2>
                          <span className="rounded-md bg-[#EBF6FD] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0A699E]">
                            @{previewData.campus.email_domain}
                          </span>
                          {previewData.isVerifiedForCampus && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F6EE] px-2 py-0.5 text-[11px] font-bold text-[#146343]">
                              <CheckCircle2
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              <span>{tr("Terverifikasi", "Verified")}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-selat-muted">
                          {tr(
                            `${previewData.matchedFaculties.length} unit terdata`,
                            `${previewData.matchedFaculties.length} ${previewData.matchedFaculties.length === 1 ? "unit" : "units"} listed`
                          )}{" "}
                          ·{" "}
                          {tr(
                            `${previewData.summary.sepi_atau_kosong} sepi/kosong`,
                            `${previewData.summary.sepi_atau_kosong} quiet/empty`
                          )}
                          {previewData.lockedUnits.length > 0 &&
                            tr(
                              ` · ${previewData.lockedUnits.length} unit privat`,
                              ` · ${previewData.lockedUnits.length} private`
                            )}
                        </p>
                      </div>
                    </div>

                    <Link
                      href={`/kampus/${previewData.campus.slug}`}
                      className="selat-btn-primary inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
                    >
                      <span>{tr("Buka semua", "View all")}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>

                  {previewData.allMatchedLocked ? (
                    <div className="mt-3.5 rounded-2xl border border-[#B4E1FA] bg-[#EEF8FE] p-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#0A699E]">
                          <Lock className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div>
                          <p className="text-sm font-extrabold text-selat-navy">
                            {previewData.matchedFaculties.length === 1
                              ? tr(
                                  `${previewData.matchedFaculties[0].name} terdaftar di SELAT`,
                                  `${previewData.matchedFaculties[0].name} is on SELAT`
                                )
                              : tr(
                                  `${previewData.campus.name} terdaftar di SELAT`,
                                  `${previewData.campus.name} is on SELAT`
                                )}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted">
                            {tr(
                              "Daftar ruang unit ini khusus sivitas terverifikasi",
                              "This unit's room list is only for verified members from"
                            )}{" "}
                            <span className="font-mono font-bold text-selat-navy">
                              @{previewData.campus.email_domain}
                            </span>
                            .
                          </p>
                        </div>
                      </div>
                      <div className="mt-3.5 flex flex-wrap gap-2">
                        <Link
                          href={`/masuk?tab=masuk&campus=${encodeURIComponent(previewData.campus.slug)}&next=${encodeURIComponent(`/kampus/${previewData.campus.slug}`)}`}
                          className="selat-btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                        >
                          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {tr(
                              `Masuk @${previewData.campus.email_domain}`,
                              `Sign in with @${previewData.campus.email_domain}`
                            )}
                          </span>
                        </Link>
                        <Link
                          href={`/masuk?tab=daftar&campus=${encodeURIComponent(previewData.campus.slug)}&next=${encodeURIComponent(`/kampus/${previewData.campus.slug}`)}`}
                          className="inline-flex min-h-[44px] items-center rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-semibold text-selat-navy hover:bg-[#F7FBFE]"
                        >
                          {tr("Daftar akun kampus", "Create a campus account")}
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
                        {previewData.previewRooms.slice(0, 6).map((room) => (
                          <Link
                            key={room.id}
                            href={`/ruang/${room.id}`}
                            className="group flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border border-[#E3F0FA] bg-[#F9FCFF] px-3.5 py-2 transition-colors hover:border-[#8CC9EE] hover:bg-white"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold text-selat-navy group-hover:text-selat-link">
                                {room.name}
                              </p>
                              <p className="truncate text-xs font-medium text-selat-muted">
                                {room.faculty_short_name} ·{" "}
                                {room.occupancy_count !== null
                                  ? tr(
                                      `${room.occupancy_count}/${room.capacity} orang`,
                                      `${room.occupancy_count}/${room.capacity} people`
                                    )
                                  : tr(
                                      `Kapasitas ${room.capacity}`,
                                      `Capacity ${room.capacity}`
                                    )}
                              </p>
                            </div>
                            <StatusBadge status={room.status} size="sm" />
                          </Link>
                        ))}
                      </div>

                      {previewData.lockedUnits.length > 0 && (
                        <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-[#B4E1FA] bg-[#EEF8FE] p-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-start gap-2">
                            <Lock
                              className="mt-0.5 h-4 w-4 shrink-0 text-[#0A699E]"
                              aria-hidden="true"
                            />
                            <p className="text-xs leading-relaxed font-medium text-selat-navy">
                              <strong className="font-bold">
                                {previewData.lockedUnits
                                  .map((u) => u.short_name)
                                  .join(", ")}
                              </strong>{" "}
                              {tr(
                                `privat khusus @${previewData.campus.email_domain}.`,
                                `${previewData.lockedUnits.length === 1 ? "is" : "are"} private to @${previewData.campus.email_domain}.`
                              )}
                            </p>
                          </div>
                          <Link
                            href={`/masuk?tab=masuk&campus=${encodeURIComponent(previewData.campus.slug)}&next=${encodeURIComponent(`/kampus/${previewData.campus.slug}`)}`}
                            className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-[#0A699E] ring-1 ring-[#B4E1FA] hover:bg-[#DDF3FD]"
                          >
                            {tr("Masuk / Daftar", "Sign in / Sign up")}
                          </Link>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                /* Matching Campuses Picker List */
                <div className="p-3 sm:p-4">
                  <p className="px-2 pb-2 text-xs font-bold text-selat-subtle">
                    {tr(
                      `Pilih kampus terdaftar (${searchMatches.length})`,
                      `Choose a registered campus (${searchMatches.length})`
                    )}
                  </p>
                  <div className="space-y-1.5">
                    {searchMatches.map(({ campus, matchedFaculties }) => {
                      const privateCount = matchedFaculties.filter(
                        (f) => f.require_campus_login
                      ).length;
                      return (
                        <button
                          key={campus.id}
                          type="button"
                          onClick={() => {
                            setSelectedCampusSlug(campus.slug);
                            scrollSearchIntoView();
                          }}
                          className="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors hover:bg-[#EFF7FD]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EBF6FD] text-[#0A699E]">
                              <Building2
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-extrabold text-selat-navy">
                                {campus.name}
                              </p>
                              <p className="truncate text-xs font-medium text-selat-muted">
                                {tr(
                                  `${matchedFaculties.length} fakultas/unit`,
                                  `${matchedFaculties.length} ${matchedFaculties.length === 1 ? "faculty/unit" : "faculties/units"}`
                                )}
                                {privateCount > 0
                                  ? tr(
                                      ` · ${privateCount} mode privat`,
                                      ` · ${privateCount} private`
                                    )
                                  : ""}{" "}
                                · @{campus.email_domain}
                              </p>
                            </div>
                          </div>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-selat-subtle"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
