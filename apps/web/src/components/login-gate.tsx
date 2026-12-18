"use client";

import React, { useState } from "react";
import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, CheckCircle2, KeyRound, Mail, ShieldCheck, X } from "lucide-react";
import { isAllowedCampusEmail, useSelat } from "@/context/selat-context";

function LoginFormContent({
  compact = false,
  reason,
  onCancelModal,
}: {
  compact?: boolean;
  reason?: string | null;
  onCancelModal?: () => void;
}) {
  const {
    sendCampusOtp,
    verifyCampusOtp,
    signInDemoStudent,
    enterGuestMode,
  } = useSelat();

  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState<string>("");
  const [otpCode, setOtpCode] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleaned = email.trim().toLowerCase();
    if (!cleaned) {
      setFormError("Masukkan alamat email kampus Anda terlebih dahulu.");
      return;
    }

    if (!isAllowedCampusEmail(cleaned)) {
      setFormError(
        "Gunakan email resmi kampus (.ac.id), misalnya @ui.ac.id, @itpln.ac.id, @apps.ipb.ac.id, atau @mahasiswa.itb.ac.id."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await sendCampusOtp(cleaned);
      if (res.usedFallbackDemo) {
        signInDemoStudent(cleaned);
        return;
      }
      setStep("otp");
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Gagal mengirim kode verifikasi ke email kampus."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (otpCode.trim().length < 6) {
      setFormError("Masukkan kode OTP dari email kampus Anda.");
      return;
    }

    setIsSubmitting(true);
    try {
      await verifyCampusOtp(email, otpCode);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Kode OTP tidak valid."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="w-full">
      {reason && (
        <div className="mb-4 rounded-xl border border-[#B4E1FA] bg-[#EBF7FE] px-3.5 py-2.5 text-xs font-medium text-[#0A699E]">
          {reason}
        </div>
      )}

      {step === "email" ? (
        <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor={compact ? "modal-campus-email" : "campus-email"}
              className="mb-1.5 block text-sm font-semibold text-selat-navy"
            >
              Email kampus
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                aria-hidden="true"
              />
              <input
                id={compact ? "modal-campus-email" : "campus-email"}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="nama.mahasiswa@ui.ac.id"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
              />
            </div>
            <p className="mt-1.5 text-xs font-medium text-selat-muted">
              Kode OTP dikirim ke email resmi kampus{" "}
              <span className="font-semibold text-selat-navy">@ui.ac.id</span>{" "}
              (mendukung domain akademik <span className="font-semibold text-selat-navy">.ac.id</span>).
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
              {isSubmitting ? "Mengirim kode OTP..." : "Kirim kode verifikasi"}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleOtpSubmit} className="space-y-4" noValidate>
          <div className="rounded-xl border border-[#B8E8D4] bg-[#E3F6EE] px-3.5 py-2.5 text-xs font-medium text-[#146343]">
            Kode verifikasi OTP telah dikirim ke{" "}
            <span className="font-bold">{email.trim().toLowerCase()}</span>.
          </div>

          <div>
            <label
              htmlFor={compact ? "modal-otp-code" : "otp-code"}
              className="mb-1.5 block text-sm font-semibold text-selat-navy"
            >
              Kode OTP email kampus
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                aria-hidden="true"
              />
              <input
                id={compact ? "modal-otp-code" : "otp-code"}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                placeholder="123456"
                value={otpCode}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, "");
                  setOtpCode(digitsOnly);
                  if (formError) setFormError(null);
                }}
                className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 font-mono text-base font-semibold tracking-[0.25em] text-selat-navy placeholder:tracking-normal placeholder:text-selat-subtle/70 focus:border-selat-action focus:bg-white"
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
              {isSubmitting ? "Memverifikasi..." : "Verifikasi & masuk"}
            </span>
          </button>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => {
                setStep("email");
                setOtpCode("");
                setFormError(null);
              }}
              className="min-h-[44px] cursor-pointer px-1 text-xs font-semibold text-selat-link underline underline-offset-4 hover:text-selat-action-hover"
            >
              Ganti alamat email
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={async () => {
                setFormError(null);
                setIsSubmitting(true);
                try {
                  await sendCampusOtp(email);
                } catch (err) {
                  setFormError(
                    err instanceof Error
                      ? err.message
                      : "Gagal mengirim ulang kode."
                  );
                } finally {
                  setIsSubmitting(false);
                }
              }}
              className="min-h-[44px] cursor-pointer px-1 text-xs font-semibold text-selat-muted hover:text-selat-navy"
            >
              Kirim ulang kode
            </button>
          </div>
        </form>
      )}

      {/* Instant Demo Student & Guest Actions */}
      <div className="mt-5 space-y-2.5 border-t border-[#E4F0FA] pt-4">
        <button
          type="button"
          onClick={() => signInDemoStudent(email)}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EBF6FD] px-4 py-2.5 text-xs font-semibold text-[#0A699E] transition-colors hover:bg-[#DDF0FC]"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Masuk cepat Akun Demo (mahasiswa@ui.ac.id)</span>
        </button>

        {!compact ? (
          <button
            type="button"
            onClick={enterGuestMode}
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl border border-transparent px-4 py-2.5 text-sm font-semibold text-selat-link underline decoration-selat-link/45 underline-offset-4 transition-colors hover:bg-[#F1F8FD] hover:text-selat-action-hover"
          >
            Lihat tanpa masuk
          </button>
        ) : (
          onCancelModal && (
            <button
              type="button"
              onClick={onCancelModal}
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold text-selat-muted hover:bg-[#F1F8FD] hover:text-selat-navy"
            >
              Tetap lanjut sebagai tamu
            </button>
          )
        )}
      </div>
    </div>
  );
}

export function LoginGateScreen() {
  return (
    <div className="selat-hero-gradient relative flex min-h-screen flex-col justify-between overflow-hidden">
      {/* Top Brand Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-6 sm:px-8">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/80 bg-white/90 shadow-xs">
            <Image
              src="/brand/selat-logo-mark.svg"
              alt="Logo SELAT"
              width={28}
              height={17}
              priority
            />
          </div>
          <div>
            <p className="text-base font-extrabold tracking-tight text-selat-navy">
              SELAT
            </p>
            <p className="text-xs font-medium text-selat-muted">
              Universitas Indonesia
            </p>
          </div>
        </div>
        <span className="rounded-full border border-selat-border bg-white/85 px-3 py-1 text-xs font-semibold text-selat-muted">
          Portal Mahasiswa
        </span>
      </header>

      {/* Main Centered Login Card + Sely Mascot */}
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 py-8 sm:max-w-[440px]">
        <div className="mb-3 flex flex-col items-center text-center">
          <Image
            src="/brand/sely-lambai.svg"
            alt="Maskot Sely menyapa"
            width={118}
            height={131}
            priority
            className="drop-shadow-xs"
          />
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            Masuk dengan Email Kampus
          </h1>
          <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-selat-muted">
            Cek ruang belajar yang masih lega di lingkungan Universitas
            Indonesia sebelum berangkat.
          </p>
        </div>

        <section
          aria-label="Formulir masuk mahasiswa"
          className="selat-card w-full rounded-3xl p-6 sm:p-7"
        >
          <LoginFormContent />
        </section>

        <p className="mt-4 text-center text-xs font-medium text-selat-muted">
          Privasi terjaga: kamera hanya menghitung jumlah orang, gambar langsung
          dihapus di perangkat lokal kampus.
        </p>
      </main>

      {/* Campus Building Silhouette Footer (DT-01 / MB-01) */}
      <div
        className="pointer-events-none relative w-full select-none overflow-hidden"
        aria-hidden="true"
      >
        <Image
          src="/brand/siluet-gedung.svg"
          alt=""
          width={1440}
          height={170}
          className="h-auto min-h-[76px] w-full object-cover object-bottom opacity-90"
        />
      </div>
    </div>
  );
}

export function LoginPromptDialog() {
  const { loginModalReason, closeLoginModal } = useSelat();
  const isOpen = Boolean(loginModalReason);

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && closeLoginModal()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-selat-border bg-white p-6 shadow-xl focus:outline-none">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <Image
                src="/brand/sely-senyum.svg"
                alt="Maskot Sely"
                width={52}
                height={57}
              />
              <div>
                <Dialog.Title className="text-lg font-extrabold text-selat-navy">
                  Masuk Akun Kampus
                </Dialog.Title>
                <Dialog.Description className="text-xs font-medium text-selat-muted">
                  Fitur Favorit & Laporan khusus mahasiswa terverifikasi.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Tutup dialog masuk"
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-selat-muted hover:bg-selat-input hover:text-selat-navy"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <LoginFormContent
            compact
            reason={loginModalReason}
            onCancelModal={closeLoginModal}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
