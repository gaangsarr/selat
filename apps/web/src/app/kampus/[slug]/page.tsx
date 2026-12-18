"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  Lock,
  LogIn,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserPlus,
  X,
} from "lucide-react";
import { RoomCard } from "@/components/room-card";
import { useSelat } from "@/context/selat-context";
import { computeRoomsSummary } from "@/lib/status-engine";
import { doesEmailMatchCampusDomain, type RoomStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/language-context";
import { facilityLabel } from "@/lib/i18n/labels";

type StatusBucket = "all" | "quiet" | "busy" | "inactive" | RoomStatus;

function CampusPortalContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const campusSlug = (params?.slug || "").toLowerCase();

  const {
    campuses,
    faculties,
    rooms,
    session,
    isLoading,
    error,
    refreshRooms,
    signOut,
  } = useSelat();
  const { language, tr } = useLanguage();

  const initialFaculty = searchParams.get("fakultas") || "all";

  const [searchInput, setSearchInput] = useState<string>("");
  const [appliedQuery, setAppliedQuery] = useState<string>("");
  const [selectedFaculty, setSelectedFaculty] = useState<string>(initialFaculty);
  const [selectedStatus, setSelectedStatus] = useState<StatusBucket>("all");
  const [statusMenuOpen, setStatusMenuOpen] = useState<boolean>(false);
  const [facultyMenuOpen, setFacultyMenuOpen] = useState<boolean>(false);

  const listSectionRef = useRef<HTMLElement | null>(null);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);
  const facultyDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!facultyMenuOpen && !statusMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (
        facultyMenuOpen &&
        facultyDropdownRef.current &&
        !facultyDropdownRef.current.contains(target)
      ) {
        setFacultyMenuOpen(false);
      }
      if (
        statusMenuOpen &&
        statusDropdownRef.current &&
        !statusDropdownRef.current.contains(target)
      ) {
        setStatusMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setFacultyMenuOpen(false);
        setStatusMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [facultyMenuOpen, statusMenuOpen]);

  const campus = useMemo(
    () => campuses.find((c) => c.slug.toLowerCase() === campusSlug) ?? null,
    [campuses, campusSlug]
  );

  const campusFaculties = useMemo(() => {
    if (!campus) return [];
    return faculties
      .filter((f) => f.campus_id === campus.id)
      .sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [campus, faculties]);

  const campusRooms = useMemo(() => {
    if (!campus) return [];
    return rooms.filter((r) => r.campus_id === campus.id);
  }, [campus, rooms]);

  const isVerifiedForCampus = useMemo(() => {
    if (!campus || session.mode !== "student" || session.isDemoAccount) {
      return false;
    }
    return doesEmailMatchCampusDomain(session.email, campus.email_domain);
  }, [campus, session.email, session.isDemoAccount, session.mode]);

  const lockedFaculties = useMemo(() => {
    const visibleFacultyIds = new Set(campusRooms.map((r) => r.faculty_id));
    return campusFaculties.filter(
      (fac) =>
        fac.require_campus_login &&
        !isVerifiedForCampus &&
        !visibleFacultyIds.has(fac.id)
    );
  }, [campusFaculties, campusRooms, isVerifiedForCampus]);

  const lockedFacultySlugSet = useMemo(
    () => new Set(lockedFaculties.map((f) => f.slug)),
    [lockedFaculties]
  );

  const selectedLockedFaculty = useMemo(
    () =>
      selectedFaculty !== "all"
        ? lockedFaculties.find((f) => f.slug === selectedFaculty) ?? null
        : null,
    [lockedFaculties, selectedFaculty]
  );

  const allFacultiesLocked =
    campusFaculties.length > 0 &&
    lockedFaculties.length === campusFaculties.length &&
    campusRooms.length === 0;

  const campusSummary = useMemo(
    () => computeRoomsSummary(campusRooms),
    [campusRooms]
  );

  const activeQuery = (searchInput.trim() || appliedQuery).toLowerCase();

  const filteredRooms = useMemo(() => {
    return campusRooms.filter((room) => {
      if (selectedFaculty !== "all" && room.faculty_slug !== selectedFaculty) {
        return false;
      }

      if (selectedStatus === "quiet") {
        if (room.status !== "Kosong" && room.status !== "Sepi") return false;
      } else if (selectedStatus === "busy") {
        if (room.status !== "Ramai" && room.status !== "Penuh") return false;
      } else if (selectedStatus === "inactive") {
        if (
          room.status !== "Tutup" &&
          room.status !== "Tidak Ada Data Terkini"
        ) {
          return false;
        }
      } else if (selectedStatus !== "all" && room.status !== selectedStatus) {
        return false;
      }

      if (activeQuery) {
        const haystack = [
          room.name,
          room.building_location,
          room.faculty_name,
          room.faculty_short_name,
          ...room.facilities,
          // Nama fasilitas versi Inggris agar pencarian bahasa Inggris tetap cocok.
          ...room.facilities.map((fac) => facilityLabel(fac, language)),
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(activeQuery)) {
          return false;
        }
      }

      return true;
    });
  }, [activeQuery, campusRooms, language, selectedFaculty, selectedStatus]);

  const hasActiveFilter =
    Boolean(activeQuery) ||
    selectedFaculty !== "all" ||
    selectedStatus !== "all";

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  }

  function resetAllFilters() {
    setSearchInput("");
    setAppliedQuery("");
    setSelectedFaculty("all");
    setSelectedStatus("all");
  }

  async function handleSwitchCampusAccount() {
    await signOut();
    const target = `/kampus/${campus?.slug || campusSlug}`;
    router.push(
      `/masuk?tab=masuk&campus=${encodeURIComponent(campus?.slug || campusSlug)}&next=${encodeURIComponent(target)}`
    );
  }

  if (isLoading && !campus) {
    return (
      <div className="selat-hero-gradient min-h-[60vh] pt-16 md:pt-24">
        <div className="mx-auto max-w-[1320px] px-4 pt-6 sm:px-6">
          <div className="h-7 w-64 animate-pulse rounded-xl bg-white/80" />
          <div className="mt-4 h-14 w-full animate-pulse rounded-2xl bg-white/80" />
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="selat-card h-[196px] animate-pulse rounded-[20px] p-5"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error && !campus) {
    return (
      <div className="mx-auto max-w-lg px-4 pt-12 sm:px-6">
        <div
          role="alert"
          className="selat-card flex flex-col items-center rounded-3xl p-8 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECEC] text-[#B4232E]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-selat-navy">
            {tr("Data kampus belum dapat dimuat", "We couldn't load this campus")}
          </h1>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">{error}</p>
          <button
            type="button"
            onClick={() => void refreshRooms()}
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{tr("Muat ulang sekarang", "Try again")}</span>
          </button>
        </div>
      </div>
    );
  }

  if (!campus) {
    return (
      <div className="mx-auto max-w-lg px-4 pt-12 sm:px-6">
        <div className="selat-card flex flex-col items-center rounded-3xl p-8 text-center">
          <Image
            src="/brand/sely-kedip.svg"
            alt={tr("Maskot Sely mencari kampus", "Sely the mascot looking for a campus")}
            width={110}
            height={119}
          />
          <h1 className="mt-3 text-xl font-extrabold text-selat-navy">
            {tr("Kampus belum terdaftar di SELAT", "This campus isn't on SELAT yet")}
          </h1>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">
            {tr(
              "Periksa kembali alamat kampus atau pilih salah satu kampus aktif di halaman utama SELAT.",
              "Double-check the campus link, or pick one of the active campuses on the SELAT home page."
            )}
          </p>
          <Link
            href="/"
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{tr("Kembali ke pencarian kampus", "Back to campus search")}</span>
          </Link>
        </div>
      </div>
    );
  }

  const nextParam = encodeURIComponent(`/kampus/${campus.slug}`);
  const loginHref = `/masuk?tab=masuk&campus=${encodeURIComponent(campus.slug)}&next=${nextParam}`;
  const registerHref = `/masuk?tab=daftar&campus=${encodeURIComponent(campus.slug)}&next=${nextParam}`;
  const isWrongCampusStudent =
    session.mode === "student" && !isVerifiedForCampus;

  return (
    <div>
      {/* Sky Header Band + Campus Context + Search Bar */}
      <div className="selat-hero-gradient pt-16 md:pt-24">
        <div className="mx-auto max-w-[1320px] px-4 pt-5 pb-6 sm:px-6 sm:pt-6">
          {/* Campus Title */}
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-selat-navy sm:text-3xl">
              {campus.name}
            </h1>
            <p className="mt-1 text-sm font-medium text-selat-muted">
              {tr(
                `${campusFaculties.length} fakultas dan unit terdaftar`,
                `${campusFaculties.length} ${campusFaculties.length === 1 ? "faculty or unit" : "faculties and units"} registered`
              )}
            </p>
          </div>

          {/* 3-Column Non-Interactive Summary Strip (shown when there are visible rooms) */}
          {!allFacultiesLocked && (
            <div
              className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
              aria-label={tr(
                `Ringkasan ketersediaan ruang ${campus.name}`,
                `${campus.name} room availability summary`
              )}
            >
              <div className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-selat-border/85 bg-white/92 px-4 py-3 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)]">
                <span
                  className="h-3 w-3 shrink-0 rounded-full bg-[#1F8A5C]"
                  aria-hidden="true"
                />
                <span className="flex items-baseline gap-2 text-sm font-semibold text-selat-navy">
                  <strong className="text-2xl leading-none font-extrabold tracking-tight tabular-nums">
                    {campusSummary.sepi_atau_kosong}
                  </strong>
                  <span>{tr("ruang sepi atau kosong", "quiet or empty")}</span>
                </span>
              </div>

              <div className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-selat-border/85 bg-white/92 px-4 py-3 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)]">
                <span
                  className="h-3 w-3 shrink-0 rounded-full bg-[#D98600]"
                  aria-hidden="true"
                />
                <span className="flex items-baseline gap-2 text-sm font-semibold text-selat-navy">
                  <strong className="text-2xl leading-none font-extrabold tracking-tight tabular-nums">
                    {campusSummary.ramai_atau_penuh}
                  </strong>
                  <span>{tr("ruang ramai atau penuh", "busy or full")}</span>
                </span>
              </div>

              <div className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-selat-border/85 bg-white/92 px-4 py-3 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)]">
                <span
                  className="h-3 w-3 shrink-0 rounded-full bg-[#64748B]"
                  aria-hidden="true"
                />
                <span className="flex items-baseline gap-2 text-sm font-semibold text-selat-navy">
                  <strong className="text-2xl leading-none font-extrabold tracking-tight tabular-nums">
                    {campusSummary.tutup_atau_tanpa_data}
                  </strong>
                  <span>{tr("tutup atau tanpa data terkini", "closed or no recent data")}</span>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <section
        id="daftar-ruang"
        ref={listSectionRef}
        aria-labelledby="heading-daftar-ruang"
        className="mx-auto max-w-[1320px] scroll-mt-20 px-4 pt-4 sm:px-6"
      >
        {/* Full Privacy Gate when ALL faculties in campus are locked */}
        {allFacultiesLocked ? (
          <div className="selat-card mx-auto mt-4 max-w-2xl rounded-3xl p-6 text-center sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DDF3FD] text-[#0A699E]">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2
              id="heading-daftar-ruang"
              className="mt-4 text-xl font-extrabold text-selat-navy sm:text-2xl"
            >
              {tr(
                `Data ${campus.name} sudah terdaftar di SELAT`,
                `${campus.name} is already on SELAT`
              )}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed font-medium text-selat-muted">
              {tr(
                `Pengelola unit di ${campus.name} mengaktifkan perlindungan privasi sehingga daftar ruang hanya dapat dilihat oleh sivitas yang sudah terverifikasi dengan email`,
                `Units at ${campus.name} have turned on privacy protection, so the room list is only visible to campus members verified with an email from`
              )}{" "}
              <span className="font-mono font-bold text-selat-navy">
                @{campus.email_domain}
              </span>
              .
            </p>

            {isWrongCampusStudent ? (
              <div className="mt-6 space-y-3">
                <p className="rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-4 py-2.5 text-xs font-semibold text-[#7A4E00]">
                  {tr("Anda saat ini masuk dengan akun", "You're currently signed in as")}{" "}
                  <span className="font-mono">{session.email}</span>.{" "}
                  {tr(
                    `Gunakan akun @${campus.email_domain} untuk membuka ruang kampus ini.`,
                    `Use an @${campus.email_domain} account to see this campus's rooms.`
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => void handleSwitchCampusAccount()}
                  className="selat-btn-primary inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {tr(
                      `Ganti ke akun @${campus.email_domain}`,
                      `Switch to an @${campus.email_domain} account`
                    )}
                  </span>
                </button>
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                <Link
                  href={loginHref}
                  className="selat-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold sm:w-auto"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {tr(
                      `Masuk dengan @${campus.email_domain}`,
                      `Sign in with @${campus.email_domain}`
                    )}
                  </span>
                </Link>
                <Link
                  href={registerHref}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy transition-colors hover:bg-[#F1F8FD] sm:w-auto"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>{tr("Daftar akun kampus", "Create a campus account")}</span>
                </Link>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Private Faculties Notice Banner (Mixed campus: single compact strip) */}
            {lockedFaculties.length > 0 && selectedFaculty === "all" && (
              <div
                role="region"
                aria-label={tr(
                  "Unit fakultas dengan akses khusus sivitas kampus",
                  "Faculty units restricted to campus members"
                )}
                className="mb-5 flex flex-col gap-3 rounded-2xl border border-[#B4E1FA] bg-[#EEF8FE] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5 sm:items-center">
                  <Lock
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#0A699E] sm:mt-0"
                    aria-hidden="true"
                  />
                  <p className="text-xs leading-relaxed font-medium text-selat-navy sm:text-sm">
                    {tr(
                      `${lockedFaculties.length} unit privat (${lockedFaculties.map((f) => f.short_name).join(", ")}) khusus sivitas @${campus.email_domain}.`,
                      `${lockedFaculties.length} private ${lockedFaculties.length === 1 ? "unit" : "units"} (${lockedFaculties.map((f) => f.short_name).join(", ")}) for @${campus.email_domain} members only.`
                    )}
                  </p>
                </div>

                {isWrongCampusStudent ? (
                  <button
                    type="button"
                    onClick={() => void handleSwitchCampusAccount()}
                    className="selat-btn-primary inline-flex min-h-[44px] w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sm:w-auto"
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {tr(
                        `Ganti ke @${campus.email_domain}`,
                        `Switch to @${campus.email_domain}`
                      )}
                    </span>
                  </button>
                ) : (
                  <Link
                    href={loginHref}
                    className="selat-btn-primary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sm:w-auto"
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {tr(
                        `Masuk @${campus.email_domain}`,
                        `Sign in @${campus.email_domain}`
                      )}
                    </span>
                  </Link>
                )}
              </div>
            )}

            {/* Filter Bar: Title + Compact Search + Faculty Selector */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <h2
                  id="heading-daftar-ruang"
                  className="text-lg font-extrabold tracking-tight text-selat-navy sm:text-xl"
                >
                  {activeQuery
                    ? tr(
                        `Hasil pencarian "${searchInput.trim() || appliedQuery}"`,
                        `Results for "${searchInput.trim() || appliedQuery}"`
                      )
                    : tr(
                        `Daftar ruang belajar ${campus.name}`,
                        `${campus.name} study spaces`
                      )}
                </h2>

                <div className="flex flex-wrap items-center gap-2.5">
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-selat-border/80 bg-white px-3.5 text-xs font-semibold text-selat-link transition-colors hover:border-selat-border-strong hover:bg-[#EBF6FD]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr("Reset filter", "Reset filters")}</span>
                    </button>
                  )}

                  <form
                    onSubmit={handleSearchSubmit}
                    role="search"
                    aria-label={tr(
                      `Cari ruang belajar di ${campus.name}`,
                      `Search study spaces at ${campus.name}`
                    )}
                    className="flex min-h-[44px] w-full flex-1 items-center rounded-xl border border-selat-border bg-white shadow-2xs transition-[border-color,box-shadow] focus-within:border-[#0C7BB8] focus-within:ring-2 focus-within:ring-[#0C7BB8]/20 hover:border-[#8CC9EE] sm:w-[250px] sm:flex-none lg:w-[270px]"
                  >
                    <Search
                      className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-selat-muted"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(e) => {
                        setSearchInput(e.target.value);
                        if (!e.target.value.trim()) setAppliedQuery("");
                      }}
                      placeholder={tr("Cari ruang atau gedung...", "Search rooms or buildings...")}
                      aria-label={tr(
                        `Cari ruang, gedung, atau fasilitas di ${campus.name}`,
                        `Search rooms, buildings, or facilities at ${campus.name}`
                      )}
                      className="min-h-[42px] w-full bg-transparent px-2.5 text-sm font-medium text-selat-navy placeholder:text-selat-subtle/80 focus:outline-none focus-visible:!outline-none"
                    />
                    {searchInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchInput("");
                          setAppliedQuery("");
                        }}
                        aria-label={tr("Bersihkan kata pencarian", "Clear search")}
                        className="mr-1 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-selat-subtle hover:bg-[#EEF7FD] hover:text-selat-navy"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </form>

                  {/* Status Filter Card (between Search Bar & Faculty Filter) */}
                  <div
                    ref={statusDropdownRef}
                    className="relative w-full shrink-0 sm:w-auto"
                  >
                    <button
                      type="button"
                      aria-label={tr(
                        "Filter berdasarkan kondisi ruang",
                        "Filter by room condition"
                      )}
                      aria-haspopup="listbox"
                      aria-expanded={statusMenuOpen}
                      onClick={() => {
                        setStatusMenuOpen((prev) => !prev);
                        setFacultyMenuOpen(false);
                      }}
                      className={cn(
                        "inline-flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border bg-white px-3.5 text-sm font-semibold text-selat-navy shadow-2xs transition-all sm:w-auto sm:min-w-[190px]",
                        statusMenuOpen
                          ? "border-[#0C7BB8] ring-2 ring-[#0C7BB8]/20"
                          : selectedStatus !== "all"
                            ? "border-[#0C7BB8] bg-[#F1F8FD] text-[#0A699E]"
                            : "border-selat-border hover:border-[#8CC9EE]"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {selectedStatus === "quiet" ? (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#1F8A5C]"
                            aria-hidden="true"
                          />
                        ) : selectedStatus === "busy" ? (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#D98600]"
                            aria-hidden="true"
                          />
                        ) : selectedStatus === "inactive" ? (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#64748B]"
                            aria-hidden="true"
                          />
                        ) : (
                          <SlidersHorizontal
                            className="h-4 w-4 shrink-0 text-selat-muted"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">
                          {selectedStatus === "quiet"
                            ? tr("Sepi atau kosong", "Quiet or empty")
                            : selectedStatus === "busy"
                              ? tr("Ramai atau penuh", "Busy or full")
                              : selectedStatus === "inactive"
                                ? tr("Tutup / tanpa data", "Closed / no data")
                                : tr("Semua kondisi", "All statuses")}
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-selat-muted transition-transform duration-200",
                          statusMenuOpen && "rotate-180 text-[#0A699E]"
                        )}
                        aria-hidden="true"
                      />
                    </button>

                    {statusMenuOpen && (
                      <div
                        role="listbox"
                        aria-label={tr("Pilih kondisi ruang", "Choose a room status")}
                        className="absolute left-0 z-30 mt-2 w-full min-w-[235px] rounded-2xl border border-[#CBE4F8] bg-white p-1.5 shadow-[0_18px_40px_-14px_rgba(10,105,158,0.22),0_4px_12px_rgba(30,43,79,0.06)] sm:right-0 sm:left-auto"
                      >
                        {(
                          [
                            {
                              value: "all" as const,
                              label: tr("Semua kondisi", "All statuses"),
                              count: campusRooms.length,
                              dotClass: null,
                            },
                            {
                              value: "quiet" as const,
                              label: tr("Sepi atau kosong", "Quiet or empty"),
                              count: campusSummary.sepi_atau_kosong,
                              dotClass: "bg-[#1F8A5C]",
                            },
                            {
                              value: "busy" as const,
                              label: tr("Ramai atau penuh", "Busy or full"),
                              count: campusSummary.ramai_atau_penuh,
                              dotClass: "bg-[#D98600]",
                            },
                            {
                              value: "inactive" as const,
                              label: tr("Tutup / tanpa data", "Closed / no data"),
                              count: campusSummary.tutup_atau_tanpa_data,
                              dotClass: "bg-[#64748B]",
                            },
                          ] as const
                        ).map((opt) => {
                          const isSelected = selectedStatus === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setSelectedStatus(opt.value);
                                setStatusMenuOpen(false);
                              }}
                              className={cn(
                                "flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors",
                                isSelected
                                  ? "bg-[#DDF3FD] text-[#0A699E]"
                                  : "text-selat-navy hover:bg-[#EEF7FD]"
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                {opt.dotClass ? (
                                  <span
                                    className={cn(
                                      "h-2.5 w-2.5 shrink-0 rounded-full",
                                      opt.dotClass
                                    )}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <SlidersHorizontal
                                    className="h-3.5 w-3.5 shrink-0 text-selat-muted"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="truncate">{opt.label}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                <span className="rounded-md bg-[#F1F8FD] px-1.5 py-0.5 text-xs font-bold text-selat-muted tabular-nums">
                                  {opt.count}
                                </span>
                                {isSelected && (
                                  <Check
                                    className="h-4 w-4 text-[#0A699E]"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div
                    ref={facultyDropdownRef}
                    className="relative w-full shrink-0 sm:w-auto"
                  >
                    <button
                      type="button"
                      aria-label={tr(
                        "Filter berdasarkan fakultas atau unit",
                        "Filter by faculty or unit"
                      )}
                      aria-haspopup="listbox"
                      aria-expanded={facultyMenuOpen}
                      onClick={() => {
                        setFacultyMenuOpen((prev) => !prev);
                        setStatusMenuOpen(false);
                      }}
                      className={cn(
                        "inline-flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border bg-white px-3.5 text-sm font-semibold text-selat-navy shadow-2xs transition-all sm:w-auto sm:min-w-[205px] sm:max-w-[260px]",
                        facultyMenuOpen
                          ? "border-[#0C7BB8] ring-2 ring-[#0C7BB8]/20"
                          : "border-selat-border hover:border-[#8CC9EE]"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Building2
                          className="h-4 w-4 shrink-0 text-selat-muted"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {selectedFaculty === "all"
                            ? tr(
                                `Semua fakultas (${campusFaculties.length})`,
                                `All faculties (${campusFaculties.length})`
                              )
                            : campusFaculties.find(
                                (f) => f.slug === selectedFaculty
                              )?.short_name || selectedFaculty}
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-selat-muted transition-transform duration-200",
                          facultyMenuOpen && "rotate-180 text-[#0A699E]"
                        )}
                        aria-hidden="true"
                      />
                    </button>

                    {facultyMenuOpen && (
                      <div
                        role="listbox"
                        aria-label={tr("Pilih fakultas atau unit", "Choose a faculty or unit")}
                        className="absolute left-0 z-30 mt-2 max-h-72 w-full min-w-[240px] overflow-y-auto rounded-2xl border border-[#CBE4F8] bg-white p-1.5 shadow-[0_18px_40px_-14px_rgba(10,105,158,0.22),0_4px_12px_rgba(30,43,79,0.06)] sm:right-0 sm:left-auto"
                      >
                        <button
                          type="button"
                          role="option"
                          aria-selected={selectedFaculty === "all"}
                          onClick={() => {
                            setSelectedFaculty("all");
                            setFacultyMenuOpen(false);
                          }}
                          className={cn(
                            "flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors",
                            selectedFaculty === "all"
                              ? "bg-[#DDF3FD] text-[#0A699E]"
                              : "text-selat-navy hover:bg-[#EEF7FD]"
                          )}
                        >
                          <span className="truncate">
                            {tr(
                              `Semua fakultas (${campusFaculties.length})`,
                              `All faculties (${campusFaculties.length})`
                            )}
                          </span>
                          {selectedFaculty === "all" && (
                            <Check
                              className="h-4 w-4 shrink-0 text-[#0A699E]"
                              aria-hidden="true"
                            />
                          )}
                        </button>

                        {campusFaculties.map((fac) => {
                          const isSelected = selectedFaculty === fac.slug;
                          const isLocked = lockedFacultySlugSet.has(fac.slug);
                          return (
                            <button
                              key={fac.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setSelectedFaculty(fac.slug);
                                setFacultyMenuOpen(false);
                              }}
                              className={cn(
                                "flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors",
                                isSelected
                                  ? "bg-[#DDF3FD] text-[#0A699E]"
                                  : "text-selat-navy hover:bg-[#EEF7FD]"
                              )}
                            >
                              <span className="truncate">{fac.short_name}</span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                {isLocked && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF7FD] px-1.5 py-0.5 text-[11px] font-semibold text-[#0A699E]">
                                    <Lock
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    {tr("Privat", "Private")}
                                  </span>
                                )}
                                {isSelected && (
                                  <Check
                                    className="h-4 w-4 text-[#0A699E]"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Selected Specific Faculty is Locked -> Privacy Gate Card */}
            <div className="mt-5">
              {selectedLockedFaculty ? (
                <div className="selat-card mx-auto flex max-w-xl flex-col items-center rounded-3xl p-7 text-center sm:p-9">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF3FD] text-[#0A699E]">
                    <Lock className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-extrabold text-selat-navy sm:text-xl">
                    {tr(
                      `${selectedLockedFaculty.name} terdaftar di SELAT`,
                      `${selectedLockedFaculty.name} is on SELAT`
                    )}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
                    {tr(
                      "Pengelola unit ini membatasi daftar ruang khusus untuk akun terverifikasi",
                      "This unit only shows its rooms to verified accounts from"
                    )}{" "}
                    <span className="font-mono font-bold text-selat-navy">
                      @{campus.email_domain}
                    </span>
                    .
                  </p>
                  {isWrongCampusStudent ? (
                    <div className="mt-5 space-y-3">
                      <p className="rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-3.5 py-2 text-xs font-semibold text-[#7A4E00]">
                        {tr("Anda saat ini masuk sebagai", "You're currently signed in as")}{" "}
                        <span className="font-mono">{session.email}</span>.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleSwitchCampusAccount()}
                        className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                      >
                        <LogIn className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {tr(
                            `Ganti ke akun @${campus.email_domain}`,
                            `Switch to an @${campus.email_domain} account`
                          )}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <Link
                        href={loginHref}
                        className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                      >
                        <LogIn className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {tr(
                            `Masuk @${campus.email_domain}`,
                            `Sign in with @${campus.email_domain}`
                          )}
                        </span>
                      </Link>
                      <Link
                        href={registerHref}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                      >
                        <span>{tr("Daftar akun", "Sign up")}</span>
                      </Link>
                    </div>
                  )}
                </div>
              ) : filteredRooms.length === 0 ? (
                <div className="selat-card mx-auto mt-12 flex max-w-lg flex-col items-center rounded-3xl p-8 text-center sm:mt-16">
                  <Image
                    src="/brand/sely-kedip.svg"
                    alt={tr("Maskot Sely mencari ruang", "Sely the mascot searching for rooms")}
                    width={108}
                    height={117}
                  />
                  <h3 className="mt-3 text-lg font-extrabold text-selat-navy">
                    {tr(
                      "Tidak ada ruang yang cocok dengan filter ini",
                      "No rooms match these filters"
                    )}
                  </h3>
                  <p className="mt-1 text-sm font-medium text-selat-muted">
                    {tr(
                      `Coba kata kunci gedung lain atau tampilkan kembali seluruh ruang yang tersedia di ${campus.name}.`,
                      `Try a different building name, or show all available rooms at ${campus.name} again.`
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>{tr("Tampilkan semua ruang", "Show all rooms")}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredRooms.map((room) => (
                    <RoomCard key={room.id} room={room} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default function CampusPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="selat-hero-gradient min-h-[60vh] pt-16 md:pt-24">
          <div className="mx-auto max-w-[1320px] px-4 pt-6 sm:px-6">
            <div className="h-7 w-64 animate-pulse rounded-xl bg-white/80" />
            <div className="mt-4 h-14 w-full animate-pulse rounded-2xl bg-white/80" />
          </div>
        </div>
      }
    >
      <CampusPortalContent />
    </Suspense>
  );
}
