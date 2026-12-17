"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { isAllowedCampusEmail, useSelat } from "@/context/selat-context";
import { evaluatePasswordStrength } from "@/lib/password-strength";
import { doesEmailMatchCampusDomain, type Campus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/language-context";

const DEMO_STUDENT_EMAIL = "talitha.handayani@ui.ac.id";
const DEMO_STUDENT_PASSWORD = "fadlytgnf123.";

function sanitizeExplicitNextPath(raw: string | null): string | null {
  if (!raw) return null;
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.startsWith("/masuk") ||
    raw === "/"
  ) {
    return null;
  }
  return raw;
}

function resolveCampusSlugFromEmail(
  email: string | null,
  campuses: Campus[]
): string | null {
  if (!email) return null;
  const matched = campuses.find((c) =>
    doesEmailMatchCampusDomain(email, c.email_domain)
  );
  if (matched) return matched.slug;

  const domain = email.trim().toLowerCase().split("@")[1] || "";
  if (domain === "ui.ac.id" || domain.endsWith(".ui.ac.id")) return "ui";
  if (domain === "ipb.ac.id" || domain.endsWith(".ipb.ac.id")) return "ipb";
  if (domain === "itpln.ac.id" || domain.endsWith(".itpln.ac.id")) return "itpln";
  return null;
}

function resolvePostLoginPath(
  explicitNext: string | null,
  email: string | null,
  campuses: Campus[],
  fallbackCampusSlug?: string | null
): string {
  if (explicitNext) return explicitNext;
  const matchedSlug = resolveCampusSlugFromEmail(email, campuses);
  if (matchedSlug) return `/kampus/${matchedSlug}`;
  if (fallbackCampusSlug) return `/kampus/${fallbackCampusSlug}`;
  return "/";
}

function MasukPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    campuses,
    isHydrated,
    session,
    loginModalReason,
    signInWithEmailPassword,
    registerWithEmailPassword,
    verifyRegisterOtp,
    resendRegisterOtp,
    sendPasswordResetEmail,
  } = useSelat();
  const { language, tr } = useLanguage();

  const tabParam = searchParams.get("tab");
  const campusParam = (searchParams.get("campus") || "").toLowerCase();
  const initialTab = tabParam === "daftar" ? "daftar" : "masuk";
  const explicitNextPath = useMemo(
    () => sanitizeExplicitNextPath(searchParams.get("next")),
    [searchParams]
  );

  const targetCampus = useMemo(() => {
    if (campusParam) {
      return campuses.find((c) => c.slug.toLowerCase() === campusParam) ?? null;
    }
    if (explicitNextPath?.startsWith("/kampus/")) {
      const slug = explicitNextPath.split("/")[2]?.toLowerCase();
      if (slug) {
        return campuses.find((c) => c.slug.toLowerCase() === slug) ?? null;
      }
    }
    return null;
  }, [campusParam, campuses, explicitNextPath]);

  const emailLocalPart = tr("nama.mahasiswa", "your.name");
  const emailPlaceholder = targetCampus
    ? `${emailLocalPart}@${targetCampus.email_domain}`
    : `${emailLocalPart}@ui.ac.id`;

  const reason = useMemo(() => {
    if (loginModalReason) return loginModalReason;
    if (targetCampus) {
      return tr(
        `Masuk atau daftar dengan email resmi @${targetCampus.email_domain} untuk membuka daftar ruang privat di ${targetCampus.name}.`,
        `Sign in or sign up with an official @${targetCampus.email_domain} email to see private rooms at ${targetCampus.name}.`
      );
    }
    if (explicitNextPath?.startsWith("/favorit")) {
      return tr(
        "Masuk dengan akun kampus untuk melihat dan menyimpan ruang favorit.",
        "Sign in with your campus account to view and save favorite rooms."
      );
    }
    if (explicitNextPath?.startsWith("/bandingkan")) {
      return tr(
        "Masuk dengan akun kampus untuk membandingkan ruang belajar.",
        "Sign in with your campus account to compare study spaces."
      );
    }
    return null;
  }, [explicitNextPath, loginModalReason, targetCampus, tr]);

  const [activeTab, setActiveTab] = useState<"masuk" | "daftar">(initialTab);
  const [forgotMode, setForgotMode] = useState(tabParam === "lupa");
  const [resetSent, setResetSent] = useState(false);
  const [registerStep, setRegisterStep] = useState<"form" | "otp">("form");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDemoSubmitting, setIsDemoSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const hasRedirectedRef = useRef(false);
  const fallbackTimerRef = useRef<number | null>(null);

  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(password, language),
    [password, language]
  );

  useEffect(() => {
    return () => {
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
      }
    };
  }, []);

  const triggerPostLoginRedirect = useCallback(
    (destination: string) => {
      if (hasRedirectedRef.current) return;
      hasRedirectedRef.current = true;
      setIsRedirecting(true);
      router.replace(destination);
      if (typeof window !== "undefined") {
        fallbackTimerRef.current = window.setTimeout(() => {
          if (window.location.pathname.startsWith("/masuk")) {
            window.location.replace(destination);
          }
        }, 1200);
      }
    },
    [router]
  );

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "lupa") {
      setActiveTab("masuk");
      setForgotMode(true);
    } else {
      setActiveTab(t === "daftar" ? "daftar" : "masuk");
      setForgotMode(false);
    }
  }, [searchParams]);

  useEffect(() => {
    if (
      !isHydrated ||
      session.mode !== "student" ||
      isSubmitting ||
      hasRedirectedRef.current
    ) {
      return;
    }
    triggerPostLoginRedirect(
      resolvePostLoginPath(
        explicitNextPath,
        session.email,
        campuses,
        targetCampus?.slug
      )
    );
  }, [
    campuses,
    explicitNextPath,
    isHydrated,
    isSubmitting,
    session.email,
    session.mode,
    targetCampus?.slug,
    triggerPostLoginRedirect,
  ]);

  function switchTab(nextTab: "masuk" | "daftar") {
    setActiveTab(nextTab);
    setForgotMode(false);
    setResetSent(false);
    setRegisterStep("form");
    setFormError(null);
    setInfoNotice(null);
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setInfoNotice(null);

    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) {
      setFormError(
        tr(
          "Masukkan alamat email kampus Anda terlebih dahulu.",
          "Please enter your campus email first."
        )
      );
      return;
    }
    if (!isAllowedCampusEmail(cleanedEmail)) {
      setFormError(
        tr(
          "Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id.",
          "Please use an official campus email (.ac.id), such as @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, or @mahasiswa.itb.ac.id."
        )
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await sendPasswordResetEmail(cleanedEmail);
      setResetSent(true);
      setInfoNotice(
        tr(
          `Link atur ulang kata sandi telah dikirim ke ${cleanedEmail}. Periksa kotak masuk atau folder Spam Anda.`,
          `We've sent a password reset link to ${cleanedEmail}. Check your inbox or spam folder.`
        )
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr(
              "Gagal mengirim link atur ulang kata sandi.",
              "Couldn't send the password reset link."
            )
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setInfoNotice(null);

    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) {
      setFormError(
        tr(
          "Masukkan alamat email kampus Anda terlebih dahulu.",
          "Please enter your campus email first."
        )
      );
      return;
    }
    if (!isAllowedCampusEmail(cleanedEmail)) {
      setFormError(
        tr(
          "Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id.",
          "Please use an official campus email (.ac.id), such as @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, or @mahasiswa.itb.ac.id."
        )
      );
      return;
    }
    if (password.length < 6) {
      setFormError(
        tr(
          "Kata sandi minimal 6 karakter.",
          "Your password must be at least 6 characters."
        )
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await signInWithEmailPassword(cleanedEmail, password);
      toast.success(tr("Berhasil masuk ke SELAT.", "You're signed in to SELAT."));
      triggerPostLoginRedirect(
        resolvePostLoginPath(
          explicitNextPath,
          cleanedEmail,
          campuses,
          targetCampus?.slug
        )
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr("Gagal masuk ke akun Anda.", "Couldn't sign you in.")
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    setFormError(null);
    setInfoNotice(null);
    setEmail(DEMO_STUDENT_EMAIL);
    setPassword(DEMO_STUDENT_PASSWORD);

    setIsSubmitting(true);
    setIsDemoSubmitting(true);
    try {
      await signInWithEmailPassword(DEMO_STUDENT_EMAIL, DEMO_STUDENT_PASSWORD);
      toast.success(
        tr(
          "Berhasil masuk dengan akun demo mahasiswa UI.",
          "Signed in with the UI student demo account."
        )
      );
      triggerPostLoginRedirect(
        resolvePostLoginPath(
          explicitNextPath,
          DEMO_STUDENT_EMAIL,
          campuses,
          targetCampus?.slug
        )
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr(
              "Gagal masuk dengan akun demo.",
              "Couldn't sign in with the demo account."
            )
      );
    } finally {
      setIsSubmitting(false);
      setIsDemoSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setInfoNotice(null);

    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) {
      setFormError(
        tr(
          "Masukkan alamat email kampus Anda terlebih dahulu.",
          "Please enter your campus email first."
        )
      );
      return;
    }
    if (!isAllowedCampusEmail(cleanedEmail)) {
      setFormError(
        tr(
          "Pendaftaran hanya menerima email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id.",
          "Sign-up only accepts official campus emails (.ac.id), such as @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, or @mahasiswa.itb.ac.id."
        )
      );
      return;
    }
    if (password.length < 6) {
      setFormError(
        tr(
          "Kata sandi minimal 6 karakter.",
          "Your password must be at least 6 characters."
        )
      );
      return;
    }
    if (password !== confirmPassword) {
      setFormError(tr("Konfirmasi kata sandi tidak sama.", "Passwords don't match."));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await registerWithEmailPassword(cleanedEmail, password);
      if (!res.needsOtp) {
        toast.success(tr("Akun berhasil dibuat.", "Your account has been created."));
        triggerPostLoginRedirect(
          resolvePostLoginPath(
            explicitNextPath,
            cleanedEmail,
            campuses,
            targetCampus?.slug
          )
        );
        return;
      }
      setRegisterStep("otp");
      setInfoNotice(
        tr(
          `Kode OTP 6 digit telah dikirim ke ${cleanedEmail}. Verifikasi ini hanya dilakukan sekali saat pendaftaran.`,
          `We've sent a 6-digit code to ${cleanedEmail}. You only need to verify once, when you sign up.`
        )
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr("Gagal mendaftarkan akun kampus.", "Couldn't create your campus account.")
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerifyOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (otpCode.trim().length < 6) {
      setFormError(
        tr(
          "Masukkan kode verifikasi 6 digit dari email kampus Anda.",
          "Enter the 6-digit verification code from your campus email."
        )
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await verifyRegisterOtp(email, otpCode);
      toast.success(
        tr(
          "Email kampus terverifikasi. Selamat datang di SELAT!",
          "Campus email verified. Welcome to SELAT!"
        )
      );
      triggerPostLoginRedirect(
        resolvePostLoginPath(
          explicitNextPath,
          email,
          campuses,
          targetCampus?.slug
        )
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr("Kode OTP tidak valid.", "That code isn't valid.")
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendOtp() {
    setFormError(null);
    setIsResending(true);
    try {
      await resendRegisterOtp(email);
      setInfoNotice(
        tr(
          `Kode OTP baru telah dikirim ulang ke ${email.trim().toLowerCase()}.`,
          `We've sent a new code to ${email.trim().toLowerCase()}.`
        )
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr("Gagal mengirim ulang kode OTP.", "Couldn't resend the code.")
      );
    } finally {
      setIsResending(false);
    }
  }

  if (isRedirecting) {
    return (
      <div className="selat-hero-gradient flex min-h-screen items-center justify-center px-6">
        <div className="selat-card flex max-w-sm flex-col items-center gap-3 rounded-3xl px-8 py-7 text-center">
          <div
            className="h-9 w-9 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]"
            aria-hidden="true"
          />
          <p className="text-sm font-bold text-selat-navy">
            {tr("Berhasil masuk ke SELAT", "Signed in to SELAT")}
          </p>
          <p className="text-xs font-medium text-selat-muted">
            {tr(
              "Mengalihkan ke portal ruang belajar...",
              "Taking you to the study space portal..."
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="selat-hero-gradient relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-8 sm:px-6">
      {/* Campus Building Silhouette Background */}
      <div
        className="pointer-events-none absolute right-0 bottom-0 left-0 z-0 select-none"
        aria-hidden="true"
      >
        <Image
          src="/brand/siluet-gedung.svg"
          alt=""
          width={1440}
          height={170}
          priority
          className="h-auto min-h-[110px] w-full object-cover object-bottom opacity-95"
        />
      </div>

      <div className="relative z-10 w-full max-w-[640px]">
        {/* Back Link */}
        <div className="mb-4 flex items-center justify-between">
          <Link
            href={targetCampus ? `/kampus/${targetCampus.slug}` : "/"}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-selat-navy transition-colors hover:bg-white/70"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>
              {targetCampus
                ? tr(`Kembali ke ${targetCampus.name}`, `Back to ${targetCampus.name}`)
                : tr("Kembali ke Beranda", "Back to home")}
            </span>
          </Link>
        </div>

        {/* Main Auth Card */}
        <div className="selat-card rounded-3xl p-6 sm:px-10 sm:py-9">
          {/* Brand Header */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF6FD]">
                <Image
                  src="/brand/selat-logo-mark.svg"
                  alt={tr("Logo SELAT", "SELAT logo")}
                  width={30}
                  height={18}
                  priority
                />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-selat-navy">
                  {forgotMode
                    ? tr("Atur Ulang Kata Sandi", "Reset Your Password")
                    : activeTab === "masuk"
                      ? tr("Masuk ke SELAT", "Sign in to SELAT")
                      : tr("Daftar Akun Kampus", "Create a Campus Account")}
                </h1>
                <p className="text-xs font-medium text-selat-muted">
                  {tr("Portal Okupansi Ruang Belajar", "Study Space Occupancy Portal")}
                </p>
              </div>
            </div>
            <Image
              src="/brand/sely-senyum.svg"
              alt={tr("Maskot Sely", "Sely the mascot")}
              width={52}
              height={57}
              priority
              className="h-14 w-auto shrink-0 object-contain"
            />
          </div>

          {/* Redirect Reason Callout */}
          {reason && (
            <div className="mb-5 rounded-xl border border-[#B4E1FA] bg-[#EBF7FE] px-3.5 py-2.5 text-xs font-semibold text-[#0A699E]">
              {reason}
            </div>
          )}

          {/* Mode Tabs (Masuk vs Daftar) */}
          <div
            className="mb-6 grid grid-cols-2 gap-1.5 rounded-2xl bg-[#EDF5FB] p-1"
            role="tablist"
            aria-label={tr("Pilih mode autentikasi", "Choose sign-in or sign-up")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "masuk"}
              onClick={() => switchTab("masuk")}
              className={cn(
                "min-h-[44px] cursor-pointer rounded-xl text-sm font-bold transition-all",
                activeTab === "masuk"
                  ? "bg-white text-selat-navy shadow-xs"
                  : "text-selat-muted hover:text-selat-navy"
              )}
            >
              {tr("Masuk", "Sign in")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "daftar"}
              onClick={() => switchTab("daftar")}
              className={cn(
                "min-h-[44px] cursor-pointer rounded-xl text-sm font-bold transition-all",
                activeTab === "daftar"
                  ? "bg-white text-selat-navy shadow-xs"
                  : "text-selat-muted hover:text-selat-navy"
              )}
            >
              {tr("Daftar", "Sign up")}
            </button>
          </div>

          {forgotMode ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4" noValidate>
              {infoNotice && (
                <div className="rounded-xl border border-[#B8E8D4] bg-[#E3F6EE] px-3.5 py-2.5 text-xs font-medium text-[#146343]">
                  {infoNotice}
                </div>
              )}

              <div>
                <label
                  htmlFor="forgot-email"
                  className="mb-1.5 block text-sm font-semibold text-selat-navy"
                >
                  {tr("Email kampus terdaftar", "Registered campus email")}
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                    aria-hidden="true"
                  />
                  <input
                    id="forgot-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder={emailPlaceholder}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                  />
                </div>
                <p className="mt-1.5 text-xs font-medium text-selat-muted">
                  {tr(
                    "Kami akan mengirimkan link atur ulang kata sandi ke email kampus Anda.",
                    "We'll send a password reset link to your campus email."
                  )}
                </p>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
                >
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="selat-btn-primary inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>
                  {isSubmitting
                    ? tr("Mengirim link reset...", "Sending reset link...")
                    : resetSent
                      ? tr("Kirim Ulang Link Reset", "Resend Reset Link")
                      : tr("Kirim Link Atur Ulang", "Send Reset Link")}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <p className="pt-1 text-center text-xs font-medium text-selat-muted">
                {tr("Ingat kata sandi Anda?", "Remember your password?")}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setResetSent(false);
                    setFormError(null);
                    setInfoNotice(null);
                  }}
                  className="cursor-pointer font-bold text-selat-link underline underline-offset-4 hover:text-selat-action-hover"
                >
                  {tr("Kembali ke Masuk", "Back to sign in")}
                </button>
              </p>
            </form>
          ) : activeTab === "masuk" ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-sm font-semibold text-selat-navy"
                >
                  {tr("Email kampus", "Campus email")}
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder={emailPlaceholder}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-semibold text-selat-navy"
                  >
                    {tr("Kata sandi", "Password")}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setResetSent(false);
                      setFormError(null);
                      setInfoNotice(null);
                    }}
                    className="cursor-pointer text-xs font-bold text-selat-link hover:text-selat-action-hover hover:underline"
                  >
                    {tr("Lupa kata sandi?", "Forgot password?")}
                  </button>
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder={tr("Masukkan kata sandi", "Enter your password")}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-12 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? tr("Sembunyikan kata sandi", "Hide password")
                        : tr("Tampilkan kata sandi", "Show password")
                    }
                    className="absolute top-1/2 right-1.5 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-selat-subtle hover:bg-white/70 hover:text-selat-navy"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-xs font-medium text-selat-muted">
                  {tr(
                    "Akun terdaftar langsung masuk tanpa perlu kode OTP lagi.",
                    "Registered accounts sign in directly, with no OTP code needed."
                  )}
                </p>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
                >
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="selat-btn-primary inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>
                  {isSubmitting && !isDemoSubmitting
                    ? tr("Memeriksa akun...", "Checking your account...")
                    : tr("Masuk", "Sign in")}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="border-t border-[#EBF3FA] pt-4">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleDemoLogin()}
                  className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EBF6FD] px-3.5 py-2.5 text-xs font-semibold text-[#0A699E] transition-colors hover:bg-[#DDF0FC] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isDemoSubmitting
                      ? tr("Masuk dengan akun demo...", "Signing in with demo account...")
                      : tr(
                          "Masuk cepat Akun Demo UI (talitha.handayani@ui.ac.id)",
                          "Quick sign-in with UI Demo Account (talitha.handayani@ui.ac.id)"
                        )}
                  </span>
                </button>
              </div>

              <p className="pt-1 text-center text-xs font-medium text-selat-muted">
                {tr("Belum punya akun SELAT?", "Don't have a SELAT account?")}{" "}
                <button
                  type="button"
                  onClick={() => switchTab("daftar")}
                  className="cursor-pointer font-bold text-selat-link underline underline-offset-4 hover:text-selat-action-hover"
                >
                  {tr("Daftar dengan email kampus", "Sign up with your campus email")}
                </button>
              </p>
            </form>
          ) : registerStep === "form" ? (
            <form
              onSubmit={handleRegisterSubmit}
              className="space-y-4"
              noValidate
            >
              <div>
                <label
                  htmlFor="reg-email"
                  className="mb-1.5 block text-sm font-semibold text-selat-navy"
                >
                  {tr("Email kampus", "Campus email")}
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                    aria-hidden="true"
                  />
                  <input
                    id="reg-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder={emailPlaceholder}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                  />
                </div>
                <p className="mt-1.5 text-xs font-medium text-selat-muted">
                  {tr(
                    "Mendukung domain akademik resmi",
                    "Works with official academic domains"
                  )}{" "}
                  <span className="font-semibold text-selat-navy">.ac.id</span>.{" "}
                  {tr(
                    "Kode OTP 6 digit hanya dikirim sekali saat pendaftaran.",
                    "We'll only send a 6-digit OTP code once, when you sign up."
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-password"
                    className="mb-1.5 block text-sm font-semibold text-selat-navy"
                  >
                    {tr("Buat kata sandi", "Create a password")}
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder={tr("Minimal 6 karakter", "At least 6 characters")}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-11 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? tr("Sembunyikan kata sandi", "Hide password")
                          : tr("Tampilkan kata sandi", "Show password")
                      }
                      className="absolute top-1/2 right-1 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-selat-subtle hover:bg-white/70 hover:text-selat-navy"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm-password"
                    className="mb-1.5 block text-sm font-semibold text-selat-navy"
                  >
                    {tr("Konfirmasi kata sandi", "Confirm password")}
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-confirm-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder={tr("Ulangi kata sandi", "Re-enter your password")}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Live 4-Bar Password Strength Meter */}
              <div className="space-y-1.5" aria-live="polite">
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((barIdx) => (
                    <span
                      key={barIdx}
                      className="h-1.5 rounded-full transition-colors duration-200"
                      style={{
                        backgroundColor:
                          barIdx <= passwordStrength.level
                            ? passwordStrength.barColor
                            : "#DCEAF5",
                      }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  {passwordStrength.level > 0 ? (
                    <span className="font-medium text-selat-muted">
                      {tr("Keamanan:", "Strength:")}{" "}
                      <strong className={cn("font-bold", passwordStrength.textColor)}>
                        {passwordStrength.label}
                      </strong>
                    </span>
                  ) : (
                    <span className="font-medium text-selat-muted">
                      {tr("Tingkat keamanan kata sandi", "Password strength")}
                    </span>
                  )}
                  <span className="font-medium text-selat-subtle">
                    {passwordStrength.hint}
                  </span>
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
                >
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="selat-btn-primary inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>
                  {isSubmitting
                    ? tr("Mengirim kode OTP...", "Sending OTP code...")
                    : tr("Daftar & Kirim Kode OTP", "Sign Up & Send OTP Code")}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <p className="pt-1 text-center text-xs font-medium text-selat-muted">
                {tr("Sudah punya akun?", "Already have an account?")}{" "}
                <button
                  type="button"
                  onClick={() => switchTab("masuk")}
                  className="cursor-pointer font-bold text-selat-link underline underline-offset-4 hover:text-selat-action-hover"
                >
                  {tr("Langsung masuk di sini", "Sign in here")}
                </button>
              </p>
            </form>
          ) : (
            <form
              onSubmit={handleVerifyOtpSubmit}
              className="space-y-4"
              noValidate
            >
              {infoNotice && (
                <div className="rounded-xl border border-[#B8E8D4] bg-[#E3F6EE] px-3.5 py-2.5 text-xs font-medium text-[#146343]">
                  {infoNotice}
                </div>
              )}

              <div>
                <label
                  htmlFor="reg-otp"
                  className="mb-1.5 block text-sm font-semibold text-selat-navy"
                >
                  {tr("Kode verifikasi (OTP)", "Verification code (OTP)")}
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                    aria-hidden="true"
                  />
                  <input
                    id="reg-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder={tr("Masukkan 6 digit kode OTP", "Enter the 6-digit OTP code")}
                    value={otpCode}
                    onChange={(e) => {
                      setOtpCode(e.target.value.replace(/\s+/g, ""));
                      if (formError) setFormError(null);
                    }}
                    className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 font-mono text-base font-semibold tracking-widest text-selat-navy placeholder:font-sans placeholder:tracking-normal placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                  />
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
                >
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="selat-btn-primary inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmitting
                    ? tr("Memverifikasi OTP...", "Verifying code...")
                    : tr("Verifikasi & Selesaikan Daftar", "Verify & Finish Sign-Up")}
                </span>
              </button>

              <div className="flex items-center justify-between pt-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setRegisterStep("form");
                    setOtpCode("");
                    setFormError(null);
                  }}
                  className="min-h-[40px] cursor-pointer text-selat-muted hover:text-selat-navy"
                >
                  {tr("Ubah email", "Change email")}
                </button>
                <button
                  type="button"
                  disabled={isResending}
                  onClick={() => void handleResendOtp()}
                  className="min-h-[40px] cursor-pointer text-selat-link hover:text-selat-action-hover disabled:opacity-50"
                >
                  {isResending
                    ? tr("Mengirim ulang...", "Resending...")
                    : tr("Kirim ulang OTP", "Resend code")}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MasukPage() {
  return (
    <Suspense
      fallback={
        <div className="selat-hero-gradient flex min-h-screen items-center justify-center px-6">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]" />
        </div>
      }
    >
      <MasukPageContent />
    </Suspense>
  );
}
