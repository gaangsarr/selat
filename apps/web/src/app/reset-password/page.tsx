"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { useSelat } from "@/context/selat-context";
import { evaluatePasswordStrength } from "@/lib/password-strength";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/language-context";

type ResetErrorCode = "no_service" | "invalid_link" | "expired_link";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { updateStudentPassword } = useSelat();
  const { language, tr } = useLanguage();

  const [sessionState, setSessionState] = useState<
    "checking" | "ready" | "invalid"
  >("checking");
  const [errorReason, setErrorReason] = useState<ResetErrorCode | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(newPassword, language),
    [newPassword, language]
  );

  const errorReasonText =
    errorReason === "no_service"
      ? tr(
          "Layanan autentikasi belum terhubung.",
          "The sign-in service isn't connected yet."
        )
      : errorReason === "expired_link"
        ? tr(
            "Tautan atur ulang kata sandi sudah kedaluwarsa atau pernah digunakan. Silakan minta link baru.",
            "This password reset link has expired or was already used. Please request a new one."
          )
        : tr(
            "Tautan atur ulang kata sandi tidak valid atau sudah kedaluwarsa.",
            "This password reset link is invalid or has expired."
          );

  useEffect(() => {
    let isMounted = true;
    const supabase = createClient();

    if (!supabase) {
      setSessionState("invalid");
      setErrorReason("no_service");
      return;
    }

    const authSub = supabase.auth.onAuthStateChange((event, sbSession) => {
      if (!isMounted) return;
      if (event === "PASSWORD_RECOVERY" || sbSession?.user) {
        setSessionState("ready");
      }
    });

    async function verifyRecoveryLink() {
      const urlErr =
        searchParams.get("error_description") || searchParams.get("error");
      if (urlErr) {
        if (isMounted) {
          setSessionState("invalid");
          setErrorReason("invalid_link");
        }
        return;
      }

      const tokenHash = searchParams.get("token_hash");
      const type = searchParams.get("type");
      if (tokenHash && supabase) {
        const { error: otpErr } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: type === "email" ? "email" : "recovery",
        });
        if (!otpErr) {
          if (isMounted) setSessionState("ready");
          return;
        }
      }

      const code = searchParams.get("code");
      if (code && supabase) {
        const { error: exchErr } = await supabase.auth.exchangeCodeForSession(
          code
        );
        if (!exchErr) {
          if (isMounted) setSessionState("ready");
          return;
        }
      }

      if (supabase) {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user) {
          if (isMounted) setSessionState("ready");
          return;
        }
      }

      // Give implicit hash recovery a brief moment to settle
      window.setTimeout(async () => {
        if (!isMounted || !supabase) return;
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user) {
          setSessionState("ready");
        } else {
          setSessionState("invalid");
          setErrorReason("expired_link");
        }
      }, 900);
    }

    void verifyRecoveryLink();

    return () => {
      isMounted = false;
      authSub.data.subscription.unsubscribe();
    };
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (newPassword.length < 6) {
      setFormError(
        tr(
          "Kata sandi baru minimal 6 karakter.",
          "Your new password must be at least 6 characters."
        )
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError(tr("Konfirmasi kata sandi tidak sama.", "Passwords don't match."));
      return;
    }

    setIsSubmitting(true);
    try {
      await updateStudentPassword(newPassword);
      toast.success(
        tr(
          "Kata sandi berhasil diperbarui. Selamat datang kembali!",
          "Password updated. Welcome back!"
        )
      );
      router.replace("/");
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr("Gagal menyimpan kata sandi baru.", "Couldn't save your new password.")
      );
    } finally {
      setIsSubmitting(false);
    }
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
        <div className="mb-4 flex items-center justify-between">
          <Link
            href="/masuk"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-selat-navy transition-colors hover:bg-white/70"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{tr("Kembali ke Masuk", "Back to sign in")}</span>
          </Link>
        </div>

        <div className="selat-card rounded-3xl p-6 sm:px-10 sm:py-9">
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
                  {tr("Buat Kata Sandi Baru", "Create a New Password")}
                </h1>
                <p className="text-xs font-medium text-selat-muted">
                  {tr(
                    "Atur ulang kata sandi akun mahasiswa SELAT",
                    "Reset the password for your SELAT student account"
                  )}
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

          {sessionState === "checking" ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]" />
              <p className="text-sm font-semibold text-selat-muted">
                {tr(
                  "Memverifikasi tautan atur ulang kata sandi...",
                  "Checking your password reset link..."
                )}
              </p>
            </div>
          ) : sessionState === "invalid" ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-[#F8C6CA] bg-[#FDECEC] p-4 text-xs font-semibold text-[#B4232E]">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <p>
                  {errorReasonText}
                </p>
              </div>
              <Link
                href="/masuk?tab=lupa"
                className="selat-btn-primary inline-flex min-h-[46px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                {tr("Minta Link Reset Baru", "Request a New Reset Link")}
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1.5 block text-sm font-semibold text-selat-navy"
                  >
                    {tr("Kata sandi baru", "New password")}
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                      aria-hidden="true"
                    />
                    <input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder={tr("Minimal 6 karakter", "At least 6 characters")}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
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
                    htmlFor="confirm-new-password"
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
                      id="confirm-new-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder={tr("Ulangi kata sandi baru", "Re-enter your new password")}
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
                      <strong
                        className={cn("font-bold", passwordStrength.textColor)}
                      >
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
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmitting
                    ? tr("Menyimpan kata sandi...", "Saving password...")
                    : tr("Simpan & Masuk ke Beranda", "Save & Go to Home")}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="selat-hero-gradient flex min-h-screen items-center justify-center px-6">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-[#BFE6FA] border-t-[#0C7BB8]" />
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
