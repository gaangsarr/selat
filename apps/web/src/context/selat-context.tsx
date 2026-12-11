"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import {
  type RawSupabaseRoomRow,
  fetchPortalData,
  mapSupabaseRowToRoom,
  sortRoomsForStudent,
} from "@/lib/api";
import { computeRoomsSummary, evaluateRoomState } from "@/lib/status-engine";
import { createClient } from "@/lib/supabase/client";
import type {
  Faculty,
  Room,
  RoomsSummary,
  StudentSession,
} from "@/lib/types";

export const ALLOWED_CAMPUS_DOMAINS = [
  "ui.ac.id",
  "itpln.ac.id",
  "ipb.ac.id",
  "apps.ipb.ac.id",
  "itb.ac.id",
  "mahasiswa.itb.ac.id",
  "std.stei.itb.ac.id",
  "sbm-itb.ac.id",
] as const;

const SESSION_STORAGE_MODE_KEY = "selat_v3_session_mode";
const SESSION_STORAGE_WELCOME_KEY = "selat_v3_welcome_seen";
const LOCAL_STORAGE_COMPARE_KEY = "selat_v3_compare_ids";
const LOCAL_STORAGE_DEMO_USER_KEY = "selat_v3_demo_student";
const LOCAL_STORAGE_FAV_PREFIX = "selat_v3_favorites_";

export function isAllowedCampusEmail(rawEmail: string): boolean {
  const cleaned = rawEmail.trim().toLowerCase();
  const parts = cleaned.split("@");
  if (parts.length !== 2 || !parts[0]) return false;
  const domain = parts[1];
  if (
    ALLOWED_CAMPUS_DOMAINS.some(
      (allowed) => domain === allowed || domain.endsWith(`.${allowed}`)
    )
  ) {
    return true;
  }
  // Allow official Indonesian university academic domains (*.ac.id) for cross-campus team & judges
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ac\.id$/.test(domain);
}

function deriveDisplayName(email: string): string {
  const local = email.split("@")[0] || "Mahasiswa";
  return local
    .replace(/[._-]+/g, " ")
    .replace(/\d+/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ") || "Mahasiswa UI";
}

interface SelatContextValue {
  faculties: Faculty[];
  rooms: Room[];
  summary: RoomsSummary;
  dataSource: "fastapi" | "supabase";
  isLoading: boolean;
  error: string | null;
  isRealtimeConnected: boolean;
  isHydrated: boolean;
  session: StudentSession;
  showWelcome: boolean;
  loginModalReason: string | null;
  compareIds: string[];
  favoriteIds: string[];
  refreshRooms: () => Promise<void>;
  enterGuestMode: () => void;
  sendCampusOtp: (email: string) => Promise<{ usedFallbackDemo?: boolean }>;
  verifyCampusOtp: (email: string, code: string) => Promise<void>;
  signInDemoStudent: (customEmail?: string) => void;
  signOut: () => Promise<void>;
  openLoginGate: (reason?: string) => void;
  closeLoginModal: () => void;
  dismissWelcome: () => void;
  toggleCompare: (roomId: string) => void;
  clearCompare: () => void;
  isInCompare: (roomId: string) => boolean;
  toggleFavorite: (room: Room) => Promise<void>;
  isFavorite: (roomId: string) => boolean;
}

const SelatContext = createContext<SelatContextValue | null>(null);

const EMPTY_SUMMARY: RoomsSummary = {
  sepi_atau_kosong: 0,
  ramai_atau_penuh: 0,
  tutup_atau_tanpa_data: 0,
};

export function SelatProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = Boolean(pathname?.startsWith("/admin"));

  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [dataSource, setDataSource] = useState<"fastapi" | "supabase">(
    "supabase"
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isRealtimeConnected, setIsRealtimeConnected] =
    useState<boolean>(false);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);

  const [session, setSession] = useState<StudentSession>({
    mode: "unauthenticated",
    email: null,
    displayName: null,
    userId: null,
    isDemoAccount: false,
  });

  const [showWelcome, setShowWelcome] = useState<boolean>(false);
  const [loginModalReason, setLoginModalReason] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const facultiesRef = useRef<Faculty[]>([]);
  facultiesRef.current = faculties;

  const triggerWelcomeOnce = useCallback(() => {
    if (typeof window === "undefined") return;
    const alreadySeen =
      window.sessionStorage.getItem(SESSION_STORAGE_WELCOME_KEY) === "1";
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!alreadySeen && !prefersReducedMotion) {
      window.sessionStorage.setItem(SESSION_STORAGE_WELCOME_KEY, "1");
      setShowWelcome(true);
    } else {
      window.sessionStorage.setItem(SESSION_STORAGE_WELCOME_KEY, "1");
    }
  }, []);

  const dismissWelcome = useCallback(() => {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(SESSION_STORAGE_WELCOME_KEY, "1");
    }
    setShowWelcome(false);
  }, []);

  const refreshRooms = useCallback(async () => {
    try {
      setError(null);
      const { faculties: nextFaculties, roomsPayload } =
        await fetchPortalData();
      setFaculties(nextFaculties);
      setRooms(roomsPayload.rooms);
      setDataSource(roomsPayload.source);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Gagal menyambungkan data ruang belajar.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load local favorites for an email key
  const loadLocalFavorites = useCallback((email: string | null): string[] => {
    if (typeof window === "undefined" || !email) return [];
    try {
      const raw = window.localStorage.getItem(
        `${LOCAL_STORAGE_FAV_PREFIX}${email.toLowerCase()}`
      );
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    } catch {
      return [];
    }
  }, []);

  const saveLocalFavorites = useCallback(
    (email: string | null, nextIds: string[]) => {
      if (typeof window === "undefined" || !email) return;
      window.localStorage.setItem(
        `${LOCAL_STORAGE_FAV_PREFIX}${email.toLowerCase()}`,
        JSON.stringify(nextIds)
      );
    },
    []
  );

  // Sync favorites from Supabase when signed in with a real Supabase user
  const syncSupabaseFavorites = useCallback(
    async (userId: string, email: string) => {
      const localIds = loadLocalFavorites(email);
      const supabase = createClient();
      if (!supabase || userId.startsWith("demo-")) {
        setFavoriteIds(localIds);
        return;
      }

      const { data, error: favErr } = await supabase
        .from("student_favorites")
        .select("room_id")
        .eq("user_id", userId);

      if (favErr || !data) {
        setFavoriteIds(localIds);
        return;
      }

      const dbIds = data.map((row) => row.room_id as string);
      const merged = Array.from(new Set([...dbIds, ...localIds]));
      setFavoriteIds(merged);
      saveLocalFavorites(email, merged);
    },
    [loadLocalFavorites, saveLocalFavorites]
  );

  // Hydrate auth/guest session, compare tray, and initial room data
  useEffect(() => {
    if (isAdminRoute) {
      setIsHydrated(true);
      setIsLoading(false);
      return;
    }
    let isMounted = true;

    async function bootstrap() {
      try {
        const storedCompare = window.localStorage.getItem(
          LOCAL_STORAGE_COMPARE_KEY
        );
        if (storedCompare) {
          const parsed = JSON.parse(storedCompare);
          if (Array.isArray(parsed)) {
            setCompareIds(parsed.slice(0, 3));
          }
        }
      } catch {
        // Ignore malformed storage
      }

      const supabase = createClient();
      let resolvedAuth = false;

      if (supabase) {
        const {
          data: { session: sbSession },
        } = await supabase.auth.getSession();
        if (sbSession?.user?.email && isMounted) {
          resolvedAuth = true;
          const email = sbSession.user.email.toLowerCase();
          setSession({
            mode: "student",
            email,
            displayName: deriveDisplayName(email),
            userId: sbSession.user.id,
            isDemoAccount: false,
          });
          await syncSupabaseFavorites(sbSession.user.id, email);
        }
      }

      if (!resolvedAuth && isMounted) {
        const savedDemoEmail = window.localStorage.getItem(
          LOCAL_STORAGE_DEMO_USER_KEY
        );
        const savedMode = window.sessionStorage.getItem(
          SESSION_STORAGE_MODE_KEY
        );

        if (savedDemoEmail) {
          setSession({
            mode: "student",
            email: savedDemoEmail,
            displayName: deriveDisplayName(savedDemoEmail),
            userId: "demo-student-ui",
            isDemoAccount: true,
          });
          setFavoriteIds(loadLocalFavorites(savedDemoEmail));
        } else if (savedMode === "guest") {
          setSession({
            mode: "guest",
            email: null,
            displayName: null,
            userId: null,
            isDemoAccount: false,
          });
        }
      }

      if (isMounted) {
        setIsHydrated(true);
      }

      await refreshRooms();
    }

    void bootstrap();

    // Listen to Supabase Auth state changes
    const supabase = createClient();
    const authSub = supabase?.auth.onAuthStateChange((_event, sbSession) => {
      if (!isMounted) return;
      if (sbSession?.user?.email) {
        const email = sbSession.user.email.toLowerCase();
        window.localStorage.removeItem(LOCAL_STORAGE_DEMO_USER_KEY);
        window.sessionStorage.setItem(SESSION_STORAGE_MODE_KEY, "student");
        setSession({
          mode: "student",
          email,
          displayName: deriveDisplayName(email),
          userId: sbSession.user.id,
          isDemoAccount: false,
        });
        void syncSupabaseFavorites(sbSession.user.id, email);
      }
    });

    return () => {
      isMounted = false;
      authSub?.data.subscription.unsubscribe();
    };
  }, [isAdminRoute, loadLocalFavorites, refreshRooms, syncSupabaseFavorites]);

  // Subscribe to Supabase Realtime postgres_changes on public.rooms + 30s freshness clock
  useEffect(() => {
    if (isAdminRoute) return;
    const supabase = createClient();
    if (!supabase) return;

    const channel = supabase
      .channel("selat-rooms-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms" },
        (payload) => {
          const facultyMap = new Map(
            facultiesRef.current.map((f) => [f.id, f])
          );

          if (payload.eventType === "DELETE") {
            const deletedId = (payload.old as { id?: string })?.id;
            if (!deletedId) return;
            setRooms((prev) => prev.filter((r) => r.id !== deletedId));
            return;
          }

          const newRow = payload.new as RawSupabaseRoomRow | undefined;
          if (!newRow?.id) return;

          if (facultyMap.size === 0) {
            void refreshRooms();
            return;
          }

          const updatedRoom = mapSupabaseRowToRoom(
            newRow,
            facultyMap,
            new Date()
          );

          setRooms((prev) => {
            const exists = prev.some((r) => r.id === updatedRoom.id);
            const nextList = exists
              ? prev.map((r) => (r.id === updatedRoom.id ? updatedRoom : r))
              : [...prev, updatedRoom];
            return sortRoomsForStudent(nextList);
          });
        }
      )
      .subscribe((status) => {
        setIsRealtimeConnected(status === "SUBSCRIBED");
      });

    // Re-evaluate freshness ("2 mnt lalu" -> "3 mnt lalu" & 15-min TTL) every 30s
    const freshnessTimer = window.setInterval(() => {
      const now = new Date();
      setRooms((prev) =>
        sortRoomsForStudent(
          prev.map((room) => {
            const evaluated = evaluateRoomState({
              capacity: room.capacity,
              opening_hours: room.opening_hours,
              is_temporarily_closed: room.is_temporarily_closed,
              is_paired: room.is_paired,
              last_occupancy_count: room.occupancy_count,
              last_captured_at: room.last_captured_at,
              now,
            });
            return {
              ...room,
              status: evaluated.status,
              connection_status: evaluated.connection_status,
              connection_label: evaluated.connection_label,
              occupancy_count: evaluated.occupancy_count,
              occupancy_pct: evaluated.occupancy_pct,
              minutes_since_update: evaluated.minutes_since_update,
              today_hours_label: evaluated.today_hours_label,
            };
          })
        )
      );
    }, 30_000);

    return () => {
      window.clearInterval(freshnessTimer);
      void supabase.removeChannel(channel);
    };
  }, [isAdminRoute, refreshRooms]);

  const summary = useMemo(() => {
    if (rooms.length === 0) return EMPTY_SUMMARY;
    return computeRoomsSummary(rooms);
  }, [rooms]);

  const enterGuestMode = useCallback(() => {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(SESSION_STORAGE_MODE_KEY, "guest");
      window.localStorage.removeItem(LOCAL_STORAGE_DEMO_USER_KEY);
    }
    setSession({
      mode: "guest",
      email: null,
      displayName: null,
      userId: null,
      isDemoAccount: false,
    });
    setFavoriteIds([]);
    setLoginModalReason(null);
    triggerWelcomeOnce();
  }, [triggerWelcomeOnce]);

  const sendCampusOtp = useCallback(
    async (rawEmail: string): Promise<{ usedFallbackDemo?: boolean }> => {
      const email = rawEmail.trim().toLowerCase();
      if (!isAllowedCampusEmail(email)) {
        throw new Error(
          "Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id."
        );
      }

      const supabase = createClient();
      if (!supabase) {
        return { usedFallbackDemo: true };
      }

      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });

      if (otpErr) {
        const lowerMsg = otpErr.message.toLowerCase();
        // If Supabase free-tier email rate limit is hit during UAT/demo, inform clearly
        if (
          lowerMsg.includes("rate limit") ||
          lowerMsg.includes("security purposes") ||
          lowerMsg.includes("over_email_send_rate_limit")
        ) {
          throw new Error(
            "Batas kirim email OTP tercapai sementara. Gunakan tombol Masuk Akun Demo Mahasiswa di bawah untuk lanjut menguji."
          );
        }
        throw new Error(`Gagal mengirim kode OTP: ${otpErr.message}`);
      }

      return { usedFallbackDemo: false };
    },
    []
  );

  const verifyCampusOtp = useCallback(
    async (rawEmail: string, rawCode: string): Promise<void> => {
      const email = rawEmail.trim().toLowerCase();
      const token = rawCode.trim();
      if (token.length < 6) {
        throw new Error("Masukkan kode verifikasi 6 digit dari email kampus.");
      }

      const supabase = createClient();
      if (!supabase) {
        throw new Error("Layanan autentikasi belum terhubung.");
      }

      let { data, error: verifyErr } = await supabase.auth.verifyOtp({
        email,
        token,
        type: "email",
      });

      if (verifyErr || !data.user) {
        const retrySignup = await supabase.auth.verifyOtp({
          email,
          token,
          type: "signup",
        });
        if (!retrySignup.error && retrySignup.data.user) {
          data = retrySignup.data;
          verifyErr = null;
        }
      }

      if (verifyErr || !data.user) {
        throw new Error(
          "Kode OTP tidak sesuai atau sudah kedaluwarsa. Periksa kembali kode terbaru di email Anda."
        );
      }

      window.sessionStorage.setItem(SESSION_STORAGE_MODE_KEY, "student");
      setSession({
        mode: "student",
        email,
        displayName: deriveDisplayName(email),
        userId: data.user.id,
        isDemoAccount: false,
      });
      setLoginModalReason(null);
      await syncSupabaseFavorites(data.user.id, email);
      triggerWelcomeOnce();
    },
    [syncSupabaseFavorites, triggerWelcomeOnce]
  );

  const signInDemoStudent = useCallback(
    (customEmail?: string) => {
      const cleanCustom = customEmail?.trim().toLowerCase();
      const email =
        cleanCustom && isAllowedCampusEmail(cleanCustom)
          ? cleanCustom
          : "mahasiswa@ui.ac.id";

      if (typeof window !== "undefined") {
        window.localStorage.setItem(LOCAL_STORAGE_DEMO_USER_KEY, email);
        window.sessionStorage.setItem(SESSION_STORAGE_MODE_KEY, "student");
      }

      const existingFavs = loadLocalFavorites(email);
      setSession({
        mode: "student",
        email,
        displayName: deriveDisplayName(email),
        userId: "demo-student-ui",
        isDemoAccount: true,
      });
      setFavoriteIds(existingFavs);
      setLoginModalReason(null);
      triggerWelcomeOnce();
      toast.success(`Masuk sebagai ${email}`);
    },
    [loadLocalFavorites, triggerWelcomeOnce]
  );

  const signOut = useCallback(async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(LOCAL_STORAGE_DEMO_USER_KEY);
      window.sessionStorage.removeItem(SESSION_STORAGE_MODE_KEY);
      window.sessionStorage.removeItem(SESSION_STORAGE_WELCOME_KEY);
    }
    setSession({
      mode: "unauthenticated",
      email: null,
      displayName: null,
      userId: null,
      isDemoAccount: false,
    });
    setFavoriteIds([]);
    setShowWelcome(false);
  }, []);

  const openLoginGate = useCallback((reason?: string) => {
    if (reason) {
      setLoginModalReason(reason);
    } else {
      // Returning straight to full-screen Login gate when clicking "Masuk"
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(SESSION_STORAGE_MODE_KEY);
      }
      setSession({
        mode: "unauthenticated",
        email: null,
        displayName: null,
        userId: null,
        isDemoAccount: false,
      });
    }
  }, []);

  const closeLoginModal = useCallback(() => {
    setLoginModalReason(null);
  }, []);

  const toggleCompare = useCallback((roomId: string) => {
    setCompareIds((prev) => {
      let next: string[];
      if (prev.includes(roomId)) {
        next = prev.filter((id) => id !== roomId);
      } else {
        if (prev.length >= 3) {
          toast.info("Maksimal 3 ruang dapat dibandingkan sekaligus.");
          return prev;
        }
        next = [...prev, roomId];
      }

      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          LOCAL_STORAGE_COMPARE_KEY,
          JSON.stringify(next)
        );
      }
      return next;
    });
  }, []);

  const clearCompare = useCallback(() => {
    setCompareIds([]);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(LOCAL_STORAGE_COMPARE_KEY);
    }
  }, []);

  const isInCompare = useCallback(
    (roomId: string) => compareIds.includes(roomId),
    [compareIds]
  );

  const isFavorite = useCallback(
    (roomId: string) => favoriteIds.includes(roomId),
    [favoriteIds]
  );

  const restoreFavorite = useCallback(
    async (room: Room) => {
      if (session.mode !== "student" || !session.email) return;

      setFavoriteIds((prev) => {
        if (prev.includes(room.id)) return prev;
        const next = [room.id, ...prev];
        saveLocalFavorites(session.email, next);
        return next;
      });

      const supabase = createClient();
      if (supabase && session.userId && !session.userId.startsWith("demo-")) {
        await supabase.from("student_favorites").upsert({
          user_id: session.userId,
          room_id: room.id,
        });
      }
    },
    [saveLocalFavorites, session.email, session.mode, session.userId]
  );

  const toggleFavorite = useCallback(
    async (room: Room) => {
      if (session.mode !== "student" || !session.email) {
        setLoginModalReason(
          "Masuk dengan email kampus untuk menyimpan ruang favorit."
        );
        return;
      }

      const currentlySaved = favoriteIds.includes(room.id);
      const nextIds = currentlySaved
        ? favoriteIds.filter((id) => id !== room.id)
        : [room.id, ...favoriteIds];

      setFavoriteIds(nextIds);
      saveLocalFavorites(session.email, nextIds);

      const supabase = createClient();
      if (supabase && session.userId && !session.userId.startsWith("demo-")) {
        if (currentlySaved) {
          await supabase
            .from("student_favorites")
            .delete()
            .eq("user_id", session.userId)
            .eq("room_id", room.id);
        } else {
          await supabase.from("student_favorites").upsert({
            user_id: session.userId,
            room_id: room.id,
          });
        }
      }

      if (currentlySaved) {
        toast(`${room.name} dihapus dari favorit.`, {
          action: {
            label: "Urungkan",
            onClick: () => {
              void restoreFavorite(room);
            },
          },
        });
      } else {
        toast.success(`${room.name} disimpan ke favorit.`);
      }
    },
    [
      favoriteIds,
      restoreFavorite,
      saveLocalFavorites,
      session.email,
      session.mode,
      session.userId,
    ]
  );

  const value = useMemo<SelatContextValue>(
    () => ({
      faculties,
      rooms,
      summary,
      dataSource,
      isLoading,
      error,
      isRealtimeConnected,
      isHydrated,
      session,
      showWelcome,
      loginModalReason,
      compareIds,
      favoriteIds,
      refreshRooms,
      enterGuestMode,
      sendCampusOtp,
      verifyCampusOtp,
      signInDemoStudent,
      signOut,
      openLoginGate,
      closeLoginModal,
      dismissWelcome,
      toggleCompare,
      clearCompare,
      isInCompare,
      toggleFavorite,
      isFavorite,
    }),
    [
      clearCompare,
      closeLoginModal,
      compareIds,
      dataSource,
      dismissWelcome,
      enterGuestMode,
      error,
      faculties,
      favoriteIds,
      isFavorite,
      isHydrated,
      isInCompare,
      isLoading,
      isRealtimeConnected,
      loginModalReason,
      openLoginGate,
      refreshRooms,
      rooms,
      sendCampusOtp,
      session,
      showWelcome,
      signInDemoStudent,
      signOut,
      summary,
      toggleCompare,
      toggleFavorite,
      verifyCampusOtp,
    ]
  );

  return (
    <SelatContext.Provider value={value}>{children}</SelatContext.Provider>
  );
}

export function useSelat(): SelatContextValue {
  const ctx = useContext(SelatContext);
  if (!ctx) {
    throw new Error("useSelat harus dipanggil di dalam SelatProvider.");
  }
  return ctx;
}
