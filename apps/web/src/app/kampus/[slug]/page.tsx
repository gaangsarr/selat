"use client";

import React, { Suspense, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Lock,
  LogIn,
  RefreshCw,
  RotateCcw,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { RoomCard } from "@/components/room-card";
import { ROOM_STATUS_CONFIG } from "@/components/status-badge";
import { useSelat } from "@/context/selat-context";
import { computeRoomsSummary } from "@/lib/status-engine";
import { doesEmailMatchCampusDomain, type RoomStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

type StatusBucket = "all" | "quiet" | "busy" | "inactive" | RoomStatus;

const LEGEND_STATUSES: RoomStatus[] = [
  "Kosong",
  "Sepi",
  "Ramai",
  "Penuh",
  "Tidak Ada Data Terkini",
  "Tutup",
];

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

  const initialFaculty = searchParams.get("fakultas") || "all";

  const [searchInput, setSearchInput] = useState<string>("");
  const [appliedQuery, setAppliedQuery] = useState<string>("");
  const [selectedFaculty, setSelectedFaculty] = useState<string>(initialFaculty);
  const [selectedStatus, setSelectedStatus] = useState<StatusBucket>("all");

  const listSectionRef = useRef<HTMLElement | null>(null);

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
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(activeQuery)) {
          return false;
        }
      }

      return true;
    });
  }, [activeQuery, campusRooms, selectedFaculty, selectedStatus]);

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
      <div className="selat-hero-gradient min-h-[60vh] md:-mt-20 md:pt-20">
        <div className="mx-auto max-w-[1320px] px-4 pt-8 sm:px-6">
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
            Data kampus belum dapat dimuat
          </h1>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">{error}</p>
          <button
            type="button"
            onClick={() => void refreshRooms()}
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Muat ulang sekarang</span>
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
            alt="Maskot Sely mencari kampus"
            width={110}
            height={119}
          />
          <h1 className="mt-3 text-xl font-extrabold text-selat-navy">
            Kampus belum terdaftar di SELAT
          </h1>
          <p className="mt-1.5 text-sm font-medium text-selat-muted">
            Periksa kembali alamat kampus atau pilih salah satu kampus aktif di
            halaman utama SELAT.
          </p>
          <Link
            href="/"
            className="selat-btn-primary mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke pencarian kampus</span>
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
        <div className="mx-auto max-w-[1320px] px-4 pt-4 pb-6 sm:px-6 sm:pt-5">
          {/* Top Breadcrumb + Quick Campus Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-selat-link transition-colors hover:bg-white/70 hover:text-selat-action-hover"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Ganti kampus</span>
            </Link>

            {campuses.length > 1 && (
              <div
                className="flex flex-wrap items-center gap-1.5"
                aria-label="Pindah cepat ke kampus lain"
              >
                {campuses.map((c) => {
                  const active = c.id === campus.id;
                  return (
                    <Link
                      key={c.id}
                      href={`/kampus/${c.slug}`}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "inline-flex min-h-[40px] items-center rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors",
                        active
                          ? "border-[#0C7BB8] bg-[#0C7BB8] text-white"
                          : "border-selat-border bg-white/85 text-selat-navy hover:border-selat-border-strong hover:bg-white"
                      )}
                    >
                      {c.name}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Campus Title & Verification Status */}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-selat-navy sm:text-3xl">
                {campus.name}
              </h1>
              <p className="mt-1 text-sm font-medium text-selat-muted">
                {campusFaculties.length} fakultas dan unit terdaftar · Domain
                resmi{" "}
                <span className="font-mono font-semibold text-selat-navy">
                  @{campus.email_domain}
                </span>
              </p>
            </div>

            {isVerifiedForCampus ? (
              <div className="inline-flex items-center gap-2 self-start rounded-xl border border-[#B8E8D4] bg-[#E3F6EE] px-3.5 py-2 text-xs font-bold text-[#146343] sm:self-auto">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Terverifikasi @{campus.email_domain}</span>
              </div>
            ) : lockedFaculties.length > 0 ? (
              <Link
                href={loginHref}
                className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-xl border border-[#B4E1FA] bg-white px-4 py-2 text-xs font-bold text-[#0A699E] shadow-2xs transition-colors hover:bg-[#EBF6FD] sm:self-auto"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {lockedFaculties.length} unit privat · Masuk @{campus.email_domain}
                </span>
              </Link>
            ) : null}
          </div>

          {/* Floating Search Pill & 3-Column Summary Strip (shown when there are visible rooms) */}
          {!allFacultiesLocked && (
            <>
              <form
                onSubmit={handleSearchSubmit}
                role="search"
                aria-label={`Cari ruang belajar di ${campus.name}`}
                className="selat-card mt-5 flex items-center gap-2 rounded-2xl p-2 transition-[border-color,box-shadow] focus-within:border-[#0C7BB8] focus-within:ring-2 focus-within:ring-[#0C7BB8]/25 sm:p-2.5"
              >
                <div className="relative flex flex-1 items-center">
                  <Search
                    className="pointer-events-none ml-3 h-5 w-5 shrink-0 text-selat-subtle"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      if (!e.target.value.trim()) setAppliedQuery("");
                    }}
                    placeholder={`Cari ruang, gedung, atau fasilitas di ${campus.name}`}
                    aria-label={`Cari ruang, gedung, atau fasilitas di ${campus.name}`}
                    className="min-h-[44px] w-full bg-transparent px-3 text-base font-medium text-selat-navy placeholder:text-selat-subtle/80 focus:outline-none focus-visible:!outline-none"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput("");
                        setAppliedQuery("");
                      }}
                      aria-label="Bersihkan kata pencarian"
                      className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-subtle hover:bg-selat-input hover:text-selat-navy"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="selat-btn-primary inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  Cari
                </button>
              </form>

              <div
                className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                aria-label={`Ringkasan ketersediaan ruang ${campus.name}`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setSelectedStatus((prev) =>
                      prev === "quiet" ? "all" : "quiet"
                    )
                  }
                  aria-pressed={selectedStatus === "quiet"}
                  className={cn(
                    "flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all",
                    selectedStatus === "quiet"
                      ? "border-[#146343] bg-[#E3F6EE] shadow-[0_6px_18px_-8px_rgba(20,99,67,0.32)] ring-2 ring-[#146343]/25"
                      : "border-selat-border/85 bg-white/92 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)] hover:border-[#8CC9EE] hover:bg-white"
                  )}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full bg-[#1F8A5C]"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-selat-navy">
                    <strong className="font-extrabold">
                      {campusSummary.sepi_atau_kosong}
                    </strong>{" "}
                    ruang sepi atau kosong
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setSelectedStatus((prev) =>
                      prev === "busy" ? "all" : "busy"
                    )
                  }
                  aria-pressed={selectedStatus === "busy"}
                  className={cn(
                    "flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all",
                    selectedStatus === "busy"
                      ? "border-[#B46900] bg-[#FFF4D6] shadow-[0_6px_18px_-8px_rgba(180,105,0,0.28)] ring-2 ring-[#D98600]/25"
                      : "border-selat-border/85 bg-white/92 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)] hover:border-[#8CC9EE] hover:bg-white"
                  )}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full bg-[#D98600]"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-selat-navy">
                    <strong className="font-extrabold">
                      {campusSummary.ramai_atau_penuh}
                    </strong>{" "}
                    ruang ramai atau penuh
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setSelectedStatus((prev) =>
                      prev === "inactive" ? "all" : "inactive"
                    )
                  }
                  aria-pressed={selectedStatus === "inactive"}
                  className={cn(
                    "flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all",
                    selectedStatus === "inactive"
                      ? "border-[#3D4A6A] bg-[#EDF1F5] shadow-[0_6px_18px_-8px_rgba(61,74,106,0.25)] ring-2 ring-[#3D4A6A]/20"
                      : "border-selat-border/85 bg-white/92 shadow-[0_6px_22px_-8px_rgba(30,43,79,0.07)] hover:border-[#8CC9EE] hover:bg-white"
                  )}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-full bg-[#64748B]"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-selat-navy">
                    <strong className="font-extrabold">
                      {campusSummary.tutup_atau_tanpa_data}
                    </strong>{" "}
                    tutup atau tanpa data terkini
                  </span>
                </button>
              </div>
            </>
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
              Data {campus.name} sudah terdaftar di SELAT
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed font-medium text-selat-muted">
              Pengelola unit di {campus.name} mengaktifkan perlindungan privasi
              sehingga daftar ruang hanya dapat dilihat oleh sivitas yang sudah
              terverifikasi dengan email{" "}
              <span className="font-mono font-bold text-selat-navy">
                @{campus.email_domain}
              </span>
              .
            </p>

            {isWrongCampusStudent ? (
              <div className="mt-6 space-y-3">
                <p className="rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-4 py-2.5 text-xs font-semibold text-[#7A4E00]">
                  Anda saat ini masuk dengan akun{" "}
                  <span className="font-mono">{session.email}</span>. Gunakan
                  akun @{campus.email_domain} untuk membuka ruang kampus ini.
                </p>
                <button
                  type="button"
                  onClick={() => void handleSwitchCampusAccount()}
                  className="selat-btn-primary inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Ganti ke akun @{campus.email_domain}</span>
                </button>
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                <Link
                  href={loginHref}
                  className="selat-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold sm:w-auto"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Masuk dengan @{campus.email_domain}</span>
                </Link>
                <Link
                  href={registerHref}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy transition-colors hover:bg-[#F1F8FD] sm:w-auto"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Daftar akun kampus</span>
                </Link>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Private Faculties Notice Banner (Mixed campus: some public, some private) */}
            {lockedFaculties.length > 0 && selectedFaculty === "all" && (
              <div
                role="region"
                aria-label="Unit fakultas dengan akses khusus sivitas kampus"
                className="mb-6 rounded-2xl border border-[#B4E1FA] bg-[#EEF8FE] p-4 sm:p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0A699E] shadow-2xs">
                      <Lock className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-extrabold text-selat-navy sm:text-[15px]">
                        {lockedFaculties.length} unit di {campus.name} membatasi
                        daftar ruang khusus sivitas @{campus.email_domain}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted">
                        Unit terdaftar:{" "}
                        <strong className="font-bold text-selat-navy">
                          {lockedFaculties.map((f) => f.short_name).join(", ")}
                        </strong>
                        .{" "}
                        {isWrongCampusStudent
                          ? `Anda saat ini masuk dengan ${session.email}.`
                          : `Masuk atau daftar dengan email @${campus.email_domain} untuk membuka daftar ruang unit tersebut.`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isWrongCampusStudent ? (
                      <button
                        type="button"
                        onClick={() => void handleSwitchCampusAccount()}
                        className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                      >
                        <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ganti ke @{campus.email_domain}</span>
                      </button>
                    ) : (
                      <>
                        <Link
                          href={loginHref}
                          className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                        >
                          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Masuk</span>
                        </Link>
                        <Link
                          href={registerHref}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-semibold text-selat-navy hover:bg-[#F7FBFE]"
                        >
                          <span>Daftar akun kampus</span>
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Filter Bar: Title + Faculty Selector + Status Chips */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="heading-daftar-ruang"
                  className="text-lg font-extrabold tracking-tight text-selat-navy sm:text-xl"
                >
                  {activeQuery
                    ? `Hasil pencarian "${searchInput.trim() || appliedQuery}"`
                    : `Daftar ruang belajar ${campus.name}`}
                </h2>

                <div className="flex flex-wrap items-center gap-2.5">
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-selat-border/80 bg-white px-3.5 text-xs font-semibold text-selat-link transition-colors hover:border-selat-border-strong hover:bg-[#EBF6FD]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset filter</span>
                    </button>
                  )}

                  <div className="relative flex shrink-0 items-center">
                    <Building2
                      className="pointer-events-none absolute left-3.5 h-4 w-4 text-selat-muted"
                      aria-hidden="true"
                    />
                    <select
                      aria-label="Filter berdasarkan fakultas atau unit"
                      value={selectedFaculty}
                      onChange={(e) => setSelectedFaculty(e.target.value)}
                      className="min-h-[44px] max-w-[260px] cursor-pointer rounded-xl border border-selat-border bg-white pr-9 pl-9 text-sm font-semibold text-selat-navy shadow-2xs hover:border-selat-border-strong"
                    >
                      <option value="all">
                        Semua fakultas ({campusFaculties.length})
                      </option>
                      {campusFaculties.map((fac) => {
                        const isLocked = lockedFacultySlugSet.has(fac.slug);
                        return (
                          <option key={fac.id} value={fac.slug}>
                            {fac.short_name}
                            {isLocked ? " (Privat)" : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
              </div>

              <div
                className="flex flex-wrap items-center gap-1.5"
                aria-label="Keterangan dan filter status ruang"
              >
                {LEGEND_STATUSES.map((st) => {
                  const cfg = ROOM_STATUS_CONFIG[st];
                  const active = selectedStatus === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        setSelectedStatus((prev) => (prev === st ? "all" : st))
                      }
                      aria-pressed={active}
                      className={cn(
                        "inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all",
                        active
                          ? `${cfg.bgClass} ${cfg.fgClass} ${cfg.borderClass} ring-1 ring-current`
                          : "border-selat-border/80 bg-white text-selat-muted hover:border-selat-border-strong hover:text-selat-navy"
                      )}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: cfg.dotColor }}
                        aria-hidden="true"
                      />
                      <span>{cfg.label}</span>
                      <span className="text-[11px] opacity-80">
                        {cfg.shortLegend}
                      </span>
                    </button>
                  );
                })}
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
                    {selectedLockedFaculty.name} terdaftar di SELAT
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
                    Pengelola unit ini membatasi daftar ruang khusus untuk akun
                    terverifikasi{" "}
                    <span className="font-mono font-bold text-selat-navy">
                      @{campus.email_domain}
                    </span>
                    .
                  </p>
                  {isWrongCampusStudent ? (
                    <div className="mt-5 space-y-3">
                      <p className="rounded-xl border border-[#F7DC9C] bg-[#FFF4D6] px-3.5 py-2 text-xs font-semibold text-[#7A4E00]">
                        Anda saat ini masuk sebagai{" "}
                        <span className="font-mono">{session.email}</span>.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleSwitchCampusAccount()}
                        className="selat-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                      >
                        <LogIn className="h-4 w-4" aria-hidden="true" />
                        <span>Ganti ke akun @{campus.email_domain}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <Link
                        href={loginHref}
                        className="selat-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                      >
                        <LogIn className="h-4 w-4" aria-hidden="true" />
                        <span>Masuk @{campus.email_domain}</span>
                      </Link>
                      <Link
                        href={registerHref}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-selat-border bg-white px-5 py-2.5 text-sm font-semibold text-selat-navy hover:bg-[#F1F8FD]"
                      >
                        <span>Daftar akun</span>
                      </Link>
                    </div>
                  )}
                </div>
              ) : filteredRooms.length === 0 ? (
                <div className="selat-card mx-auto flex max-w-lg flex-col items-center rounded-3xl p-8 text-center">
                  <Image
                    src="/brand/sely-kedip.svg"
                    alt="Maskot Sely mencari ruang"
                    width={108}
                    height={117}
                  />
                  <h3 className="mt-3 text-lg font-extrabold text-selat-navy">
                    Tidak ada ruang yang cocok dengan filter ini
                  </h3>
                  <p className="mt-1 text-sm font-medium text-selat-muted">
                    Coba kata kunci gedung lain atau tampilkan kembali seluruh
                    ruang yang tersedia di {campus.name}.
                  </p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Tampilkan semua ruang</span>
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
        <div className="selat-hero-gradient min-h-[60vh] md:-mt-20 md:pt-20">
          <div className="mx-auto max-w-[1320px] px-4 pt-8 sm:px-6">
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
