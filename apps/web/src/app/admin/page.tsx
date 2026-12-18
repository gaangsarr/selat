"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Flag,
  KeyRound,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AdminEdgeAgentPanel } from "@/components/admin/admin-edge-agent-panel";
import { AdminKeysAndRoomsPanel } from "@/components/admin/admin-keys-rooms";
import { AdminLoginScreen } from "@/components/admin/admin-login";
import {
  AdminOverviewPanel,
  type AdminTabKey,
} from "@/components/admin/admin-overview";
import { AdminPrivacyPanel } from "@/components/admin/admin-privacy-panel";
import { AdminReportsPanel } from "@/components/admin/admin-reports";
import { AdminRoomForm } from "@/components/admin/admin-room-form";
import {
  createAdminRoom,
  deleteAdminRoom,
  fetchAdminDashboardData,
  restoreAdminSession,
  signOutAdminOperator,
  updateAdminReportStatus,
  updateAdminRoom,
} from "@/lib/admin-api";
import {
  type RawSupabaseRoomRow,
  mapSupabaseRowToRoom,
  sortRoomsForStudent,
} from "@/lib/api";
import {
  type RoomPhotoSaveSubmission,
  deleteRoomPhotosFromSupabase,
  uploadRoomPhotoToSupabase,
} from "@/lib/room-photos";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useLanguage } from "@/lib/i18n/language-context";
import { reportStatusLabel } from "@/lib/i18n/labels";
import { trClient } from "@/lib/i18n/config";
import { useMainPortalUrl } from "@/lib/use-main-portal-url";
import type {
  AdminEditablePublicationStatus,
  AdminOperatorSession,
  AdminRoomUpsertInput,
  Faculty,
  FacultyApiKeyCreated,
  FacultyApiKeyMasked,
  ReportStatus,
  Room,
  RoomReport,
} from "@/lib/types";

export default function AdminDashboardPage() {
  const [isHydrating, setIsHydrating] = useState<boolean>(true);
  const { language, tr } = useLanguage();
  const [adminSession, setAdminSession] =
    useState<AdminOperatorSession | null>(null);
  const campusPortalUrl = useMainPortalUrl(
    `/kampus/${adminSession?.faculty.campus_slug || "ui"}`
  );

  const [activeTab, setActiveTab] = useState<AdminTabKey>("overview");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [apiKeys, setApiKeys] = useState<FacultyApiKeyMasked[]>([]);
  const [reports, setReports] = useState<RoomReport[]>([]);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newlyCreatedKey, setNewlyCreatedKey] =
    useState<FacultyApiKeyCreated | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [deletingRoom, setDeletingRoom] = useState<Room | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const loadDashboard = useCallback(
    async (session: AdminOperatorSession) => {
      setIsLoadingData(true);
      setLoadError(null);
      try {
        const data = await fetchAdminDashboardData(session);
        setRooms(data.rooms);
        setApiKeys(data.apiKeys);
        setReports(data.reports);
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : trClient(
                "Gagal memuat data panel operator fakultas.",
                "Couldn't load the faculty operator dashboard."
              )
        );
      } finally {
        setIsLoadingData(false);
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    async function init() {
      const restored = await restoreAdminSession();
      if (!mounted) return;
      if (restored) {
        setAdminSession(restored);
        await loadDashboard(restored);
      }
      setIsHydrating(false);
    }
    void init();
    return () => {
      mounted = false;
    };
  }, [loadDashboard]);

  // Live Supabase Realtime subscription for this faculty's rooms & student reports
  useEffect(() => {
    if (!adminSession) return;
    const supabase = createClient();
    if (!supabase) return;

    const facultyId = adminSession.faculty.id;
    const facultyMap = new Map<string, Faculty>([
      [facultyId, adminSession.faculty],
    ]);

    const channel = supabase
      .channel(`admin-faculty-${adminSession.faculty.slug}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rooms",
          filter: `faculty_id=eq.${facultyId}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string })?.id;
            if (oldId) {
              setRooms((prev) => prev.filter((r) => r.id !== oldId));
            }
            return;
          }
          const newRow = payload.new as RawSupabaseRoomRow | undefined;
          if (!newRow?.id) return;
          const mapped = mapSupabaseRowToRoom(newRow, facultyMap, new Date());
          setRooms((prev) => {
            const exists = prev.some((r) => r.id === mapped.id);
            const next = exists
              ? prev.map((r) => (r.id === mapped.id ? mapped : r))
              : [...prev, mapped];
            return sortRoomsForStudent(next);
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_reports",
          filter: `faculty_id=eq.${facultyId}`,
        },
        () => {
          void loadDashboard(adminSession);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [adminSession, loadDashboard]);

  const newReportsCount = useMemo(
    () => reports.filter((r) => r.status === "baru").length,
    [reports]
  );

  async function handleSignOut() {
    await signOutAdminOperator();
    setAdminSession(null);
    setRooms([]);
    setApiKeys([]);
    setReports([]);
    setNewlyCreatedKey(null);
  }

  async function handleCreateRoom(
    input: AdminRoomUpsertInput,
    photos: RoomPhotoSaveSubmission
  ) {
    if (!adminSession) return;
    const created = await createAdminRoom(adminSession, {
      ...input,
      photo_urls: [],
    });

    const stagedItems = photos.orderedItems.filter(
      (item): item is Extract<typeof item, { kind: "staged" }> =>
        item.kind === "staged"
    );

    let finalRoom = created;
    if (stagedItems.length > 0 && adminSession.authMode === "supabase_jwt") {
      const uploadedUrls: string[] = [];
      try {
        for (const item of stagedItems) {
          const publicUrl = await uploadRoomPhotoToSupabase(
            adminSession.faculty.id,
            created.id,
            item.file
          );
          uploadedUrls.push(publicUrl);
        }
        finalRoom = await updateAdminRoom(adminSession, created.id, {
          photo_urls: uploadedUrls,
        });
      } catch (err) {
        if (uploadedUrls.length > 0) {
          await deleteRoomPhotosFromSupabase(uploadedUrls);
        }
        setRooms((prev) =>
          sortRoomsForStudent([
            ...prev.filter((r) => r.id !== created.id),
            created,
          ])
        );
        toast.warning(
          tr(
            `${created.name} berhasil ditambahkan, tetapi foto gagal diunggah (${err instanceof Error ? err.message : "kesalahan upload"}). Anda dapat menambahkan foto ulang lewat tombol Edit.`,
            `${created.name} was added, but photo upload failed (${err instanceof Error ? err.message : "upload error"}). You can upload photos again via Edit.`
          )
        );
        setActiveTab("keys");
        return;
      }
    }

    setRooms((prev) =>
      sortRoomsForStudent([
        ...prev.filter((r) => r.id !== finalRoom.id),
        finalRoom,
      ])
    );
    toast.success(
      tr(
        `${finalRoom.name} berhasil ditambahkan ke daftar ruang ${adminSession.faculty.short_name}.`,
        `${finalRoom.name} has been added to ${adminSession.faculty.short_name}'s rooms.`
      )
    );
    setActiveTab("keys");
  }

  async function handleUpdateRoom(
    input: AdminRoomUpsertInput,
    photos: RoomPhotoSaveSubmission
  ) {
    if (!adminSession || !editingRoom) return;

    const newlyUploadedUrls: string[] = [];
    const finalPhotoUrls: string[] = [];

    try {
      for (const item of photos.orderedItems) {
        if (item.kind === "existing") {
          finalPhotoUrls.push(item.url);
        } else if (adminSession.authMode === "supabase_jwt") {
          const publicUrl = await uploadRoomPhotoToSupabase(
            adminSession.faculty.id,
            editingRoom.id,
            item.file
          );
          newlyUploadedUrls.push(publicUrl);
          finalPhotoUrls.push(publicUrl);
        }
      }

      const updated = await updateAdminRoom(adminSession, editingRoom.id, {
        ...input,
        photo_urls: finalPhotoUrls.slice(0, 3),
      });

      if (
        photos.removedExistingUrls.length > 0 &&
        adminSession.authMode === "supabase_jwt"
      ) {
        await deleteRoomPhotosFromSupabase(photos.removedExistingUrls);
      }

      setRooms((prev) =>
        sortRoomsForStudent(
          prev.map((r) => (r.id === updated.id ? updated : r))
        )
      );
      setEditingRoom(null);
      toast.success(
        tr(
          `Perubahan pada ${updated.name} berhasil disimpan.`,
          `Changes to ${updated.name} have been saved.`
        )
      );
    } catch (err) {
      if (newlyUploadedUrls.length > 0) {
        await deleteRoomPhotosFromSupabase(newlyUploadedUrls);
      }
      throw err;
    }
  }

  async function handleChangePublicationStatus(
    room: Room,
    nextStatus: AdminEditablePublicationStatus
  ) {
    if (!adminSession) return;
    try {
      const updated = await updateAdminRoom(adminSession, room.id, {
        publication_status: nextStatus,
      });
      setRooms((prev) =>
        sortRoomsForStudent(
          prev.map((r) => (r.id === updated.id ? updated : r))
        )
      );
      toast.success(
        nextStatus === "published"
          ? tr(
              `${room.name} kini berstatus Published dan tampil di Portal Mahasiswa.`,
              `${room.name} is now Published and visible on the Student Portal.`
            )
          : tr(
              `${room.name} dikembalikan ke Draft dan disembunyikan dari Portal Mahasiswa.`,
              `${room.name} has been reverted to Draft and hidden from the Student Portal.`
            )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr(
              "Gagal mengubah status publikasi ruang.",
              "Couldn't update the room's publication status."
            )
      );
    }
  }

  async function handleToggleTempClose(room: Room) {
    if (!adminSession) return;
    const nextClosed = !room.is_temporarily_closed;
    try {
      const updated = await updateAdminRoom(adminSession, room.id, {
        is_temporarily_closed: nextClosed,
      });
      setRooms((prev) =>
        sortRoomsForStudent(
          prev.map((r) => (r.id === updated.id ? updated : r))
        )
      );
      toast.success(
        nextClosed
          ? tr(
              `${room.name} ditandai Tutup Sementara di Portal Mahasiswa.`,
              `${room.name} is now marked Temporarily Closed on the Student Portal.`
            )
          : tr(
              `${room.name} dibuka kembali sesuai jadwal operasional.`,
              `${room.name} is open again on its regular schedule.`
            )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr("Gagal mengubah status buka ruang.", "Couldn't change the room's open status.")
      );
    }
  }

  async function handleConfirmDeleteRoom() {
    if (!adminSession || !deletingRoom) return;
    setIsDeleting(true);
    try {
      await deleteAdminRoom(
        adminSession,
        deletingRoom.id,
        deletingRoom.photo_urls
      );
      setRooms((prev) => prev.filter((r) => r.id !== deletingRoom.id));
      toast.success(
        tr(`${deletingRoom.name} telah dihapus.`, `${deletingRoom.name} has been deleted.`)
      );
      setDeletingRoom(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr("Gagal menghapus ruang.", "Couldn't delete the room.")
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleChangeReportStatus(
    report: RoomReport,
    nextStatus: ReportStatus,
    adminNote?: string
  ) {
    if (!adminSession) return;
    try {
      const updated = await updateAdminReportStatus(
        adminSession,
        report.id,
        nextStatus,
        adminNote
      );
      setReports((prev) =>
        prev.map((item) =>
          item.id === report.id
            ? {
                ...item,
                status: updated.status,
                admin_note: updated.admin_note,
              }
            : item
        )
      );
      toast.success(
        tr(
          `Status laporan diperbarui menjadi "${reportStatusLabel(nextStatus, "id")}".`,
          `Report status changed to "${reportStatusLabel(nextStatus, "en")}".`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr("Gagal memperbarui status laporan.", "Couldn't update the report status.")
      );
    }
  }

  if (isHydrating) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-selat-canvas px-6">
        <div className="flex flex-col items-center gap-3">
          <div
            className="h-9 w-9 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-selat-muted">
            {tr("Memuat Panel Operator Fakultas...", "Loading the Faculty Operator Panel...")}
          </p>
        </div>
      </div>
    );
  }

  if (!adminSession) {
    return (
      <AdminLoginScreen
        onAuthenticated={(sess) => {
          setAdminSession(sess);
          void loadDashboard(sess);
        }}
      />
    );
  }

  const sidebarItems: {
    key: AdminTabKey;
    label: string;
    Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
    badge?: number;
  }[] = [
    {
      key: "overview",
      label: tr("Ringkasan & koneksi", "Overview & connections"),
      Icon: LayoutDashboard,
    },
    {
      key: "keys",
      label: tr("Ruang & kunci API", "Rooms & API keys"),
      Icon: KeyRound,
    },
    {
      key: "edge-agent",
      label: tr("Unduh Edge Agent", "Download Edge Agent"),
      Icon: Download,
    },
    {
      key: "add-room",
      label: tr("Tambah ruang", "Add room"),
      Icon: PlusCircle,
    },
    {
      key: "reports",
      label: tr("Laporan kondisi", "Room reports"),
      Icon: Flag,
      badge: newReportsCount > 0 ? newReportsCount : undefined,
    },
    {
      key: "privacy",
      label: tr("Privasi & akses", "Privacy & access"),
      Icon: ShieldCheck,
    },
  ];

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-selat-canvas lg:flex-row">
      {/* Desktop Left Sidebar (264px matching Figma A-01..A-04 #406:3284) */}
      <aside className="hidden w-[264px] shrink-0 flex-col justify-between border-r border-selat-border bg-white px-5 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <div>
          <div className="flex items-center gap-3 px-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF6FD]">
              <Image
                src="/brand/selat-logo-mark.svg"
                alt={tr("Logo SELAT", "SELAT logo")}
                width={28}
                height={17}
                priority
              />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-extrabold tracking-tight text-selat-navy">
                SELAT
              </p>
              <p className="truncate text-xs font-medium text-selat-muted">
                Admin · {adminSession.faculty.short_name} UI
              </p>
            </div>
          </div>

          <nav
            aria-label={tr("Menu operator fakultas", "Faculty operator menu")}
            className="mt-7 flex flex-col gap-1.5"
          >
            {sidebarItems.map(({ key, label, Icon, badge }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-colors",
                    active
                      ? "bg-[#DDF3FD] text-[#0A699E]"
                      : "text-selat-muted hover:bg-[#F1F8FD] hover:text-selat-navy"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{label}</span>
                  </span>
                  {badge !== undefined && (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B4232E] px-1.5 text-xs font-bold text-white">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-4 border-t border-selat-border pt-4">
          <LanguageSwitcher className="w-full justify-between" />
          <a
            href={campusPortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[40px] items-center justify-between rounded-xl bg-[#F7FBFE] px-3 py-2 text-xs font-semibold text-selat-link hover:bg-[#EBF6FD]"
          >
            <span>{tr("Buka Portal Kampus", "Open Campus Portal")}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>

          <div className="px-1">
            <p className="truncate text-[13px] font-bold text-selat-navy">
              {adminSession.fullName}
            </p>
            <p className="truncate text-xs font-medium text-selat-muted">
              {adminSession.email}
            </p>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="mt-2 inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 text-xs font-semibold text-selat-muted underline underline-offset-4 hover:text-[#B4232E]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("Keluar", "Sign out")}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile / Tablet Compact Top Bar + Horizontal Tab Switcher (< 1024px) */}
      <header className="sticky top-0 z-30 w-full max-w-full border-b border-selat-border bg-white/95 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF6FD]">
              <Image
                src="/brand/selat-logo-mark.svg"
                alt={tr("Logo SELAT", "SELAT logo")}
                width={22}
                height={13}
              />
            </div>
            <div>
              <span className="text-sm font-extrabold text-selat-navy">
                Admin {adminSession.faculty.short_name}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher showIcon={false} />
            <a
              href={campusPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-selat-link hover:bg-[#EBF6FD]"
            >
              <span>Portal</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-selat-muted hover:bg-[#FDECEC] hover:text-[#B4232E]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("Keluar", "Sign out")}</span>
            </button>
          </div>
        </div>

        <nav
          aria-label={tr("Menu operator seluler", "Mobile operator menu")}
          className="flex gap-1.5 overflow-x-auto px-4 pb-2.5"
        >
          {sidebarItems.map(({ key, label, badge }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={cn(
                  "inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold",
                  active
                    ? "bg-[#DDF3FD] text-[#0A699E]"
                    : "bg-[#F7FBFE] text-selat-muted"
                )}
              >
                <span>{label}</span>
                {badge !== undefined && (
                  <span className="rounded-full bg-[#B4232E] px-1.5 py-0.5 text-[10px] text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="w-full max-w-full min-w-0 flex-1 px-4 py-5 sm:px-8 sm:py-8">
        <div className="mx-auto w-full min-w-0 max-w-[1140px]">
          {adminSession.authMode === "demo_token" && (
            <div
              role="status"
              className="mb-5 rounded-2xl border border-[#F7DC9C] bg-[#FFF4D6] px-4 py-3 text-xs leading-relaxed font-medium break-words text-[#7A4E00]"
            >
              {language === "en" ? (
                <>
                  <strong className="font-bold">Local Preview Mode:</strong> To
                  give{" "}
                  <code className="font-mono break-all">
                    admin.fasilkom@ui.ac.id
                  </code>{" "}
                  a real Supabase JWT and full RLS access (editing rooms, API
                  keys, and reports), run{" "}
                  <code className="font-mono break-all">
                    supabase/migrations/003_seed_admin_auth_user.sql
                  </code>{" "}
                  once in the Supabase SQL Editor for the{" "}
                  <strong>selat</strong> project.
                </>
              ) : (
                <>
                  <strong className="font-bold">Mode Pratinjau Lokal:</strong>{" "}
                  Agar akun{" "}
                  <code className="font-mono break-all">
                    admin.fasilkom@ui.ac.id
                  </code>{" "}
                  mendapat token JWT asli Supabase & akses penuh RLS (ubah ruang,
                  kunci API, dan laporan), jalankan file{" "}
                  <code className="font-mono break-all">
                    supabase/migrations/003_seed_admin_auth_user.sql
                  </code>{" "}
                  satu kali di SQL Editor Supabase proyek <strong>selat</strong>.
                </>
              )}
            </div>
          )}
          {loadError ? (
            <div
              role="alert"
              className="selat-card mx-auto flex max-w-lg flex-col items-center rounded-3xl p-8 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECEC] text-[#B4232E]">
                <AlertTriangle className="h-6 w-6" aria-hidden />
              </div>
              <h2 className="mt-4 text-lg font-extrabold text-selat-navy">
                {tr("Data operator belum dapat dimuat", "We couldn't load operator data")}
              </h2>
              <p className="mt-1.5 text-sm font-medium text-selat-muted">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => void loadDashboard(adminSession)}
                className="selat-btn-primary mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                <RefreshCw className="h-4 w-4" aria-hidden />
                <span>{tr("Coba lagi", "Try again")}</span>
              </button>
            </div>
          ) : isLoadingData && rooms.length === 0 ? (
            <div className="space-y-4">
              <div className="h-32 animate-pulse rounded-3xl bg-[#E4F0FA]" />
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-2xl bg-white"
                  />
                ))}
              </div>
              <div className="h-64 animate-pulse rounded-2xl bg-white" />
            </div>
          ) : activeTab === "overview" ? (
            <AdminOverviewPanel
              admin={adminSession}
              rooms={rooms}
              reports={reports}
              onNavigateTab={setActiveTab}
              onToggleTempClose={handleToggleTempClose}
              onChangePublicationStatus={handleChangePublicationStatus}
              onEditRoom={setEditingRoom}
              onRequestDeleteRoom={setDeletingRoom}
            />
          ) : activeTab === "keys" ? (
            <AdminKeysAndRoomsPanel
              admin={adminSession}
              rooms={rooms}
              apiKeys={apiKeys}
              newlyCreatedKey={newlyCreatedKey}
              onKeyRotated={(created) => {
                setNewlyCreatedKey(created);
                setApiKeys((prev) => [
                  {
                    id: created.id,
                    faculty_id: created.faculty_id,
                    label: created.label,
                    key_masked: created.key_masked,
                    is_active: true,
                    created_at: created.created_at,
                    last_used_at: null,
                  },
                  ...prev.map((k) => ({ ...k, is_active: false })),
                ]);
              }}
              onDismissCreatedKey={() => setNewlyCreatedKey(null)}
              onGoAddRoom={() => setActiveTab("add-room")}
              onToggleTempClose={handleToggleTempClose}
              onChangePublicationStatus={handleChangePublicationStatus}
              onEditRoom={setEditingRoom}
              onRequestDeleteRoom={setDeletingRoom}
            />
          ) : activeTab === "edge-agent" ? (
            <AdminEdgeAgentPanel
              admin={adminSession}
              hasActiveKey={apiKeys.some((k) => k.is_active)}
              onGoToKeys={() => setActiveTab("keys")}
            />
          ) : activeTab === "add-room" ? (
            <AdminRoomForm
              facultyShortName={adminSession.faculty.short_name}
              canUploadPhotos={adminSession.authMode === "supabase_jwt"}
              onSave={handleCreateRoom}
              onCancel={() => setActiveTab("overview")}
            />
          ) : activeTab === "privacy" ? (
            <AdminPrivacyPanel
              admin={adminSession}
              rooms={rooms}
              onPrivacyChanged={(nextVal) =>
                setAdminSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        faculty: {
                          ...prev.faculty,
                          require_campus_login: nextVal,
                        },
                      }
                    : prev
                )
              }
            />
          ) : (
            <AdminReportsPanel
              reports={reports}
              rooms={rooms}
              onChangeReportStatus={handleChangeReportStatus}
              onToggleRoomTempClose={handleToggleTempClose}
            />
          )}
        </div>
      </main>

      {/* Edit Room Modal */}
      <Dialog.Root
        open={Boolean(editingRoom)}
        onOpenChange={(open) => !open && setEditingRoom(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/45 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-selat-border bg-selat-canvas p-5 shadow-xl focus:outline-none sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <Dialog.Title className="text-xl font-extrabold text-selat-navy">
                {tr("Edit ruang belajar", "Edit study space")}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={tr("Tutup dialog edit ruang", "Close edit room dialog")}
                  className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-white hover:text-selat-navy"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </Dialog.Close>
            </div>

            {editingRoom && (
              <AdminRoomForm
                key={editingRoom.id}
                facultyShortName={adminSession.faculty.short_name}
                initialRoom={editingRoom}
                canUploadPhotos={adminSession.authMode === "supabase_jwt"}
                onSave={handleUpdateRoom}
                onCancel={() => setEditingRoom(null)}
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Delete Room Confirmation Dialog */}
      <Dialog.Root
        open={Boolean(deletingRoom)}
        onOpenChange={(open) => !open && setDeletingRoom(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/45 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-selat-border bg-white p-7 shadow-xl focus:outline-none">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDECEC] text-[#B4232E]">
              <Trash2 className="h-5 w-5" aria-hidden />
            </div>
            <Dialog.Title className="mt-4 text-xl font-bold text-selat-navy">
              {tr(`Hapus ${deletingRoom?.name}?`, `Delete ${deletingRoom?.name}?`)}
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
              {tr(
                "Ruang ini beserta riwayat log okupansi dan laporannya akan dihapus permanen dari Portal Mahasiswa SELAT. Tindakan ini eksklusif operator web dan tidak dapat dibatalkan.",
                "This room, along with its occupancy history and reports, will be permanently removed from the SELAT Student Portal. Only web operators can do this, and it can't be undone."
              )}
            </Dialog.Description>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white px-4 py-2 text-sm font-semibold text-selat-navy hover:bg-selat-input"
                >
                  {tr("Batal", "Cancel")}
                </button>
              </Dialog.Close>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDeleteRoom()}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-[#B4232E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#991B25] disabled:opacity-50"
              >
                {isDeleting
                  ? tr("Menghapus...", "Deleting...")
                  : tr("Ya, hapus ruang", "Yes, delete room")}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
