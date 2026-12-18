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
import { usePathname, useRouter } from "next/navigation";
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
  Campus,
  Faculty,
  Room,
  RoomsSummary,
  StudentSession,
} from "@/lib/types";
import { doesEmailMatchCampusDomain } from "@/lib/types";
import { trClient } from "@/lib/i18n/config";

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
  campuses: Campus[];
  faculties: Faculty[];
  rooms: Room[];
  summary: RoomsSummary;
  userCampus: Campus | null;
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
  signInWithEmailPassword: (email: string, password: string) => Promise<void>;
  registerWithEmailPassword: (
    email: string,
    password: string
  ) => Promise<{ needsOtp: boolean }>;
  verifyRegisterOtp: (email: string, code: string) => Promise<void>;
  resendRegisterOtp: (email: string) => Promise<void>;
  sendPasswordResetEmail: (email: string) => Promise<void>;
  updateStudentPassword: (newPassword: string) => Promise<void>;
  signInDemoStudent: (customEmail?: string) => void;
  signOut: () => Promise<void>;
  redirectToLogin: (
    nextPath?: string,
    reason?: string,
    tab?: "masuk" | "daftar"
  ) => void;
  openLoginGate: (reason?: string) => void;
  closeLoginModal: () => void;
  dismissWelcome: () => void;
  toggleCompare: (roomId: string) => void;
  clearCompare: () => void;
  isInCompare: (roomId: string) => boolean;
  canCompareRoom: (room: Room) => boolean;
  toggleFavorite: (room: Room) => Promise<void>;
  isFavorite: (roomId: string) => boolean;
  canFavoriteRoom: (room: Room) => boolean;
}

const SelatContext = createContext<SelatContextValue | null>(null);

const EMPTY_SUMMARY: RoomsSummary = {
  sepi_atau_kosong: 0,
  ramai_atau_penuh: 0,
  tutup_atau_tanpa_data: 0,
};

export function SelatProvider({
  children,
  isOperatorHost = false,
}: {
  children: React.ReactNode;
  isOperatorHost?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isAdminRoute = isOperatorHost || Boolean(pathname?.startsWith("/admin"));

  const [campuses, setCampuses] = useState<Campus[]>([]);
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
    mode: "guest",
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
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);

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
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const request = (async () => {
      try {
        setError(null);
        const {
          campuses: nextCampuses,
          faculties: nextFaculties,
          roomsPayload,
        } = await fetchPortalData();
        setCampuses(nextCampuses);
        setFaculties(nextFaculties);
        setRooms(roomsPayload.rooms);
        setDataSource(roomsPayload.source);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : trClient(
                "Gagal menyambungkan data ruang belajar.",
                "Couldn't load study space data."
              );
        setError(message);
      } finally {
        setIsLoading(false);
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = request;
    return request;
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

        if (savedDemoEmail) {
          resolvedAuth = true;
          setSession({
            mode: "student",
            email: savedDemoEmail,
            displayName: deriveDisplayName(savedDemoEmail),
            userId: "demo-student-ui",
            isDemoAccount: true,
          });
          setFavoriteIds(loadLocalFavorites(savedDemoEmail));
        } else {
          setSession({
            mode: "guest",
            email: null,
            displayName: null,
            userId: null,
            isDemoAccount: false,
          });
        }
      }

      if (resolvedAuth && isMounted) {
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
        void refreshRooms();
      } else if (_event === "SIGNED_OUT") {
        void refreshRooms();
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

          if (updatedRoom.publication_status !== "published") {
            setRooms((prev) => prev.filter((r) => r.id !== updatedRoom.id));
            return;
          }

          setRooms((prev) => {
            const exists = prev.some((r) => r.id === updatedRoom.id);
            const nextList = exists
              ? prev.map((r) => (r.id === updatedRoom.id ? updatedRoom : r))
              : [...prev, updatedRoom];
            return sortRoomsForStudent(nextList);
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "faculties" },
        () => {
          void refreshRooms();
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
              last_occupancy_count:
                room.last_occupancy_count ?? room.occupancy_count,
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

  const userCampus = useMemo(() => {
    if (session.mode !== "student" || !session.email) return null;
    return (
      campuses.find((campus) =>
        doesEmailMatchCampusDomain(session.email, campus.email_domain)
      ) ?? null
    );
  }, [campuses, session.email, session.mode]);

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
          trClient("Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id.", "Please use an official campus email (.ac.id), such as @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, or @mahasiswa.itb.ac.id.")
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
            trClient("Batas kirim email OTP tercapai sementara. Gunakan tombol Masuk Akun Demo Mahasiswa di bawah untuk lanjut menguji.", "We've temporarily hit the OTP email limit. Use the Student Demo Account sign-in below to keep testing.")
          );
        }
        throw new Error(trClient(`Gagal mengirim kode OTP: ${otpErr.message}`, `Couldn't send the OTP code: ${otpErr.message}`));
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
        throw new Error(trClient("Masukkan kode verifikasi 6 digit dari email kampus.", "Enter the 6-digit verification code from your campus email."));
      }

      const supabase = createClient();
      if (!supabase) {
        throw new Error(trClient("Layanan autentikasi belum terhubung.", "The sign-in service isn't connected yet."));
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
          trClient("Kode OTP tidak sesuai atau sudah kedaluwarsa. Periksa kembali kode terbaru di email Anda.", "That code is incorrect or has expired. Check your email for the latest code.")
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
      await refreshRooms();
      triggerWelcomeOnce();
    },
    [refreshRooms, syncSupabaseFavorites, triggerWelcomeOnce]
  );

  const signInWithEmailPassword = useCallback(
    async (rawEmail: string, password: string): Promise<void> => {
      const email = rawEmail.trim().toLowerCase();
      if (!isAllowedCampusEmail(email)) {
        throw new Error(
          trClient("Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id.", "Please use an official campus email (.ac.id), such as @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, or @mahasiswa.itb.ac.id.")
        );
      }
      if (!password || password.length < 6) {
        throw new Error(trClient("Kata sandi minimal 6 karakter.", "Your password must be at least 6 characters."));
      }

      const supabase = createClient();
      if (!supabase) {
        throw new Error(trClient("Layanan autentikasi belum terhubung.", "The sign-in service isn't connected yet."));
      }

      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInErr || !data.user) {
        const msg = (signInErr?.message || "").toLowerCase();
        if (msg.includes("email not confirmed")) {
          throw new Error(
            trClient("Email kampus Anda belum diverifikasi OTP. Silakan selesaikan verifikasi di tab Daftar.", "Your campus email hasn't been verified yet. Please finish verification on the Sign up tab.")
          );
        }
        if (msg.includes("invalid login credentials")) {
          throw new Error(
            trClient("Email atau kata sandi salah. Jika belum memiliki akun, silakan daftar terlebih dahulu.", "Incorrect email or password. If you don't have an account yet, please sign up first.")
          );
        }
        throw new Error(
          signInErr?.message || trClient("Gagal masuk. Periksa kembali email dan kata sandi Anda.", "Couldn't sign you in. Please check your email and password.")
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
      await refreshRooms();
      triggerWelcomeOnce();
    },
    [refreshRooms, syncSupabaseFavorites, triggerWelcomeOnce]
  );

  const registerWithEmailPassword = useCallback(
    async (
      rawEmail: string,
      password: string
    ): Promise<{ needsOtp: boolean }> => {
      const email = rawEmail.trim().toLowerCase();
      if (!isAllowedCampusEmail(email)) {
        throw new Error(
          trClient("Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id.", "Please use an official campus email (.ac.id), such as @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, or @mahasiswa.itb.ac.id.")
        );
      }
      if (!password || password.length < 6) {
        throw new Error(trClient("Kata sandi minimal 6 karakter.", "Your password must be at least 6 characters."));
      }

      const supabase = createClient();
      if (!supabase) {
        throw new Error(trClient("Layanan autentikasi belum terhubung.", "The sign-in service isn't connected yet."));
      }

      const { data, error: signUpErr } = await supabase.auth.signUp({
        email,
        password,
      });

      if (signUpErr) {
        const msg = signUpErr.message.toLowerCase();
        if (msg.includes("already registered") || msg.includes("already exists")) {
          throw new Error(
            trClient("Email kampus ini sudah terdaftar. Silakan langsung masuk di tab Masuk tanpa OTP.", "This campus email is already registered. Just sign in on the Sign in tab, no OTP needed.")
          );
        }
        if (
          msg.includes("rate limit") ||
          msg.includes("security purposes") ||
          msg.includes("over_email_send_rate_limit")
        ) {
          throw new Error(
            trClient("Batas kirim email OTP tercapai sementara. Tunggu beberapa saat lalu coba lagi.", "We've temporarily hit the OTP email limit. Please wait a moment and try again.")
          );
        }
        throw new Error(trClient(`Gagal mendaftar: ${signUpErr.message}`, `Couldn't sign you up: ${signUpErr.message}`));
      }

      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        throw new Error(
          trClient("Email kampus ini sudah terdaftar. Silakan langsung masuk di tab Masuk tanpa OTP.", "This campus email is already registered. Just sign in on the Sign in tab, no OTP needed.")
        );
      }

      if (data.session && data.user) {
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
        return { needsOtp: false };
      }

      return { needsOtp: true };
    },
    [syncSupabaseFavorites, triggerWelcomeOnce]
  );

  const verifyRegisterOtp = useCallback(
    async (rawEmail: string, rawCode: string): Promise<void> => {
      const email = rawEmail.trim().toLowerCase();
      const token = rawCode.trim();
      if (token.length < 6) {
        throw new Error(trClient("Masukkan kode verifikasi 6 digit dari email kampus.", "Enter the 6-digit verification code from your campus email."));
      }

      const supabase = createClient();
      if (!supabase) {
        throw new Error(trClient("Layanan autentikasi belum terhubung.", "The sign-in service isn't connected yet."));
      }

      let { data, error: verifyErr } = await supabase.auth.verifyOtp({
        email,
        token,
        type: "signup",
      });

      if (verifyErr || !data.user) {
        const retryEmail = await supabase.auth.verifyOtp({
          email,
          token,
          type: "email",
        });
        if (!retryEmail.error && retryEmail.data.user) {
          data = retryEmail.data;
          verifyErr = null;
        }
      }

      if (verifyErr || !data.user) {
        throw new Error(
          trClient("Kode OTP tidak sesuai atau sudah kedaluwarsa. Periksa kembali kode terbaru di email Anda.", "That code is incorrect or has expired. Check your email for the latest code.")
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
      await refreshRooms();
      triggerWelcomeOnce();
    },
    [refreshRooms, syncSupabaseFavorites, triggerWelcomeOnce]
  );

  const resendRegisterOtp = useCallback(async (rawEmail: string): Promise<void> => {
    const email = rawEmail.trim().toLowerCase();
    const supabase = createClient();
    if (!supabase) {
      throw new Error(trClient("Layanan autentikasi belum terhubung.", "The sign-in service isn't connected yet."));
    }
    const { error: resendErr } = await supabase.auth.resend({
      type: "signup",
      email,
    });
    if (resendErr) {
      throw new Error(trClient(`Gagal mengirim ulang kode OTP: ${resendErr.message}`, `Couldn't resend the OTP code: ${resendErr.message}`));
    }
  }, []);

  const sendPasswordResetEmail = useCallback(
    async (rawEmail: string): Promise<void> => {
      const email = rawEmail.trim().toLowerCase();
      if (!isAllowedCampusEmail(email)) {
        throw new Error(
          trClient("Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id.", "Please use an official campus email (.ac.id), such as @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, or @mahasiswa.itb.ac.id.")
        );
      }

      const supabase = createClient();
      if (!supabase) {
        throw new Error(trClient("Layanan autentikasi belum terhubung.", "The sign-in service isn't connected yet."));
      }

      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/reset-password`
          : undefined;

      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email,
        redirectTo ? { redirectTo } : undefined
      );

      if (resetErr) {
        const msg = resetErr.message.toLowerCase();
        if (
          msg.includes("rate limit") ||
          msg.includes("security purposes") ||
          msg.includes("over_email_send_rate_limit")
        ) {
          throw new Error(
            trClient("Batas kirim email reset tercapai sementara. Tunggu sekitar 1 menit lalu coba lagi.", "We've temporarily hit the reset email limit. Please wait about a minute and try again.")
          );
        }
        throw new Error(trClient(`Gagal mengirim link reset: ${resetErr.message}`, `Couldn't send the reset link: ${resetErr.message}`));
      }
    },
    []
  );

  const updateStudentPassword = useCallback(
    async (newPassword: string): Promise<void> => {
      if (!newPassword || newPassword.length < 6) {
        throw new Error(trClient("Kata sandi baru minimal 6 karakter.", "Your new password must be at least 6 characters."));
      }

      const supabase = createClient();
      if (!supabase) {
        throw new Error(trClient("Layanan autentikasi belum terhubung.", "The sign-in service isn't connected yet."));
      }

      const { data, error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateErr || !data.user) {
        throw new Error(
          updateErr?.message ||
            trClient("Gagal memperbarui kata sandi. Tautan reset mungkin sudah kedaluwarsa.", "Couldn't update your password. The reset link may have expired.")
        );
      }

      const email = (data.user.email || "").toLowerCase();
      if (email) {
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
      }
    },
    [syncSupabaseFavorites]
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
      toast.success(trClient(`Masuk sebagai ${email}`, `Signed in as ${email}`));
    },
    [loadLocalFavorites, triggerWelcomeOnce]
  );

  const redirectToLogin = useCallback(
    (nextPath?: string, reason?: string, tab: "masuk" | "daftar" = "masuk") => {
      setLoginModalReason(reason || null);
      const params = new URLSearchParams();
      if (tab === "daftar") params.set("tab", "daftar");
      const targetNext = nextPath ?? pathname ?? "/";
      if (targetNext && targetNext !== "/" && !targetNext.startsWith("/masuk")) {
        params.set("next", targetNext);
      }
      const qs = params.toString();
      router.push(qs ? `/masuk?${qs}` : "/masuk");
    },
    [pathname, router]
  );

  const signOut = useCallback(async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(LOCAL_STORAGE_DEMO_USER_KEY);
      window.localStorage.removeItem(LOCAL_STORAGE_COMPARE_KEY);
      window.sessionStorage.removeItem(SESSION_STORAGE_MODE_KEY);
      window.sessionStorage.removeItem(SESSION_STORAGE_WELCOME_KEY);
    }
    setSession({
      mode: "guest",
      email: null,
      displayName: null,
      userId: null,
      isDemoAccount: false,
    });
      setFavoriteIds([]);
      setCompareIds([]);
      setShowWelcome(false);
      await refreshRooms();
      if (pathname?.startsWith("/favorit") || pathname?.startsWith("/bandingkan")) {
        router.push("/");
      }
    }, [pathname, refreshRooms, router]);

  const openLoginGate = useCallback(
    (reason?: string) => {
      redirectToLogin(pathname || "/", reason, "masuk");
    },
    [pathname, redirectToLogin]
  );

  const closeLoginModal = useCallback(() => {
    setLoginModalReason(null);
  }, []);

  const isRoomInUserCampus = useCallback(
    (room: Room) => {
      if (session.mode !== "student" || !session.email) return false;
      const roomCampus = campuses.find((c) => c.id === room.campus_id);
      if (roomCampus) {
        return doesEmailMatchCampusDomain(
          session.email,
          roomCampus.email_domain
        );
      }
      if (userCampus) {
        return room.campus_id === userCampus.id;
      }
      return false;
    },
    [campuses, session.email, session.mode, userCampus]
  );

  const canCompareRoom = isRoomInUserCampus;
  const canFavoriteRoom = isRoomInUserCampus;

  const toggleCompare = useCallback(
    (roomId: string) => {
      if (session.mode !== "student") {
        redirectToLogin(
          pathname || "/bandingkan",
          trClient("Masuk dengan akun kampus untuk membandingkan ruang belajar.", "Sign in with your campus account to compare study spaces.")
        );
        return;
      }

      const alreadySelected = compareIds.includes(roomId);
      if (!alreadySelected) {
        const targetRoom = rooms.find((r) => r.id === roomId);
        if (!targetRoom || !canCompareRoom(targetRoom)) {
          toast.info(
            userCampus
              ? trClient(`Fitur bandingkan hanya tersedia untuk ruang di ${userCampus.name}.`, `Comparing is only available for rooms at ${userCampus.name}.`)
              : trClient("Kamu hanya bisa membandingkan ruang dari kampusmu sendiri.", "You can only compare rooms from your own campus.")
          );
          return;
        }
        const ownCampusSelectedCount = compareIds.filter((id) => {
          const r = rooms.find((item) => item.id === id);
          return r !== undefined && canCompareRoom(r);
        }).length;
        if (ownCampusSelectedCount >= 3) {
          toast.info(trClient("Maksimal 3 ruang dapat dibandingkan sekaligus.", "You can compare up to 3 rooms at a time."));
          return;
        }
      }

      setCompareIds((prev) => {
        const next = prev.includes(roomId)
          ? prev.filter((id) => id !== roomId)
          : [...prev, roomId];

        if (typeof window !== "undefined") {
          window.localStorage.setItem(
            LOCAL_STORAGE_COMPARE_KEY,
            JSON.stringify(next)
          );
        }
        return next;
      });
    },
    [
      canCompareRoom,
      compareIds,
      pathname,
      redirectToLogin,
      rooms,
      session.mode,
      userCampus,
    ]
  );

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
      if (!canFavoriteRoom(room)) return;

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
    [
      canFavoriteRoom,
      saveLocalFavorites,
      session.email,
      session.mode,
      session.userId,
    ]
  );

  const toggleFavorite = useCallback(
    async (room: Room) => {
      if (session.mode !== "student" || !session.email) {
        redirectToLogin(
          pathname || "/favorit",
          trClient("Masuk dengan akun kampus untuk menyimpan ruang favorit.", "Sign in with your campus account to save favorite rooms.")
        );
        return;
      }

      const currentlySaved = favoriteIds.includes(room.id);
      if (!currentlySaved && !canFavoriteRoom(room)) {
        toast.info(
          userCampus
            ? trClient(`Fitur favorit hanya tersedia untuk ruang di ${userCampus.name}.`, `Saving is only available for rooms at ${userCampus.name}.`)
            : trClient("Kamu hanya bisa memfavoritkan ruang dari kampusmu sendiri.", "You can only save rooms from your own campus.")
        );
        return;
      }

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
          const { error: upsertErr } = await supabase
            .from("student_favorites")
            .upsert({
              user_id: session.userId,
              room_id: room.id,
            });
          if (upsertErr) {
            setFavoriteIds(favoriteIds);
            saveLocalFavorites(session.email, favoriteIds);
            toast.error(
              trClient("Gagal menyimpan favorit. Pastikan ruang berasal dari kampusmu.", "Couldn't save this room. Make sure it's from your own campus.")
            );
            return;
          }
        }
      }

      if (currentlySaved) {
        toast(trClient(`${room.name} dihapus dari favorit.`, `${room.name} removed from saved rooms.`), {
          action: {
            label: trClient("Urungkan", "Undo"),
            onClick: () => {
              void restoreFavorite(room);
            },
          },
        });
      } else {
        toast.success(trClient(`${room.name} disimpan ke favorit.`, `${room.name} saved.`));
      }
    },
    [
      canFavoriteRoom,
      favoriteIds,
      pathname,
      redirectToLogin,
      restoreFavorite,
      saveLocalFavorites,
      session.email,
      session.mode,
      session.userId,
      userCampus,
    ]
  );

  const value = useMemo<SelatContextValue>(
    () => ({
      campuses,
      faculties,
      rooms,
      summary,
      userCampus,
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
      signInWithEmailPassword,
      registerWithEmailPassword,
      verifyRegisterOtp,
      resendRegisterOtp,
      sendPasswordResetEmail,
      updateStudentPassword,
      signInDemoStudent,
      signOut,
      redirectToLogin,
      openLoginGate,
      closeLoginModal,
      dismissWelcome,
      toggleCompare,
      clearCompare,
      isInCompare,
      canCompareRoom,
      toggleFavorite,
      isFavorite,
      canFavoriteRoom,
    }),
    [
      campuses,
      canCompareRoom,
      canFavoriteRoom,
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
      redirectToLogin,
      refreshRooms,
      registerWithEmailPassword,
      resendRegisterOtp,
      rooms,
      sendCampusOtp,
      sendPasswordResetEmail,
      session,
      showWelcome,
      signInDemoStudent,
      signInWithEmailPassword,
      signOut,
      summary,
      toggleCompare,
      toggleFavorite,
      updateStudentPassword,
      userCampus,
      verifyCampusOtp,
      verifyRegisterOtp,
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
