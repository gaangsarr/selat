"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";
import {
  DEMO_ADMIN_CREDENTIALS,
  signInAdminOperator,
} from "@/lib/admin-api";
import type { AdminOperatorSession } from "@/lib/types";

export function AdminLoginScreen({
  onAuthenticated,
}: {
  onAuthenticated: (session: AdminOperatorSession) => void;
}) {
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [authFailedOpen, setAuthFailedOpen] = useState<boolean>(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState<boolean>(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCustomError(null);

    if (!email.trim() || !password) {
      setAuthFailedOpen(true);
      return;
    }

    setIsSubmitting(true);
    try {
      const adminSession = await signInAdminOperator(email, password);
      onAuthenticated(adminSession);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "INVALID_CREDENTIALS";
      if (msg === "INVALID_CREDENTIALS") {
        setAuthFailedOpen(true);
      } else {
        setCustomError(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleFillDemo() {
    setEmail(DEMO_ADMIN_CREDENTIALS.email);
    setPassword(DEMO_ADMIN_CREDENTIALS.password);
    setCustomError(null);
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

      <main className="relative z-10 w-full max-w-[640px]">
        <div className="mb-4 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-selat-navy transition-colors hover:bg-white/70"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span>Kembali ke Portal Mahasiswa</span>
          </Link>
        </div>

        <section
          aria-labelledby="admin-login-heading"
          className="selat-card rounded-3xl p-6 sm:px-10 sm:py-9"
        >
          {/* Brand Header matching /masuk */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF6FD]">
                <Image
                  src="/brand/selat-logo-mark.svg"
                  alt="Logo SELAT"
                  width={30}
                  height={18}
                  priority
                />
              </div>
              <div>
                <h1
                  id="admin-login-heading"
                  className="text-xl font-extrabold tracking-tight text-selat-navy"
                >
                  Masuk sebagai Operator
                </h1>
                <p className="text-xs font-medium text-selat-muted">
                  Panel Tata Kelola Ruang Belajar Fakultas
                </p>
              </div>
            </div>
            <Image
              src="/brand/sely-senyum.svg"
              alt="Maskot Sely"
              width={52}
              height={57}
              priority
              className="h-14 w-auto shrink-0 object-contain"
            />
          </div>

          <p className="mb-5 text-sm font-medium text-selat-muted">
            Akun operator dibuat oleh admin kampus untuk masing-masing fakultas
            atau unit pengelola ruang.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="admin-email"
                className="mb-1.5 block text-sm font-semibold text-selat-navy"
              >
                Email operator
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                  aria-hidden="true"
                />
                <input
                  id="admin-email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  placeholder="admin.fasilkom@ui.ac.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-4 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="admin-password"
                  className="block text-sm font-semibold text-selat-navy"
                >
                  Kata sandi
                </label>
                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="cursor-pointer text-xs font-bold text-selat-link hover:text-selat-action-hover hover:underline"
                >
                  Lupa kata sandi?
                </button>
              </div>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-selat-subtle"
                  aria-hidden="true"
                />
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-selat-border bg-selat-input pr-12 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/75 focus:border-selat-action focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  className="absolute top-1/2 right-1.5 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-selat-subtle hover:bg-white/70 hover:text-selat-navy"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden />
                  )}
                </button>
              </div>
            </div>

            {customError && (
              <div
                role="alert"
                className="rounded-xl border border-[#F8C6CA] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#B4232E]"
              >
                {customError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="selat-btn-primary inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{isSubmitting ? "Memeriksa akun..." : "Masuk"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {/* Quick-fill Demo Admin Credentials Button */}
          <div className="mt-5 border-t border-[#EBF3FA] pt-4">
            <button
              type="button"
              onClick={handleFillDemo}
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EBF6FD] px-3.5 py-2 text-xs font-semibold text-[#0A699E] transition-colors hover:bg-[#DDF0FC]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Isi cepat akun demo Fasilkom UI</span>
            </button>
          </div>
        </section>
      </main>

      {/* Figma A-00B: Gagal Masuk (Pop-up, Isian Tetap) */}
      <Dialog.Root open={authFailedOpen} onOpenChange={setAuthFailedOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/30 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-selat-border bg-white p-7 shadow-xl focus:outline-none">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#E5484D] bg-[#FDECEC] text-[#B4232E]">
              <AlertCircle className="h-5 w-5" aria-hidden />
            </div>
            <Dialog.Title className="mt-4 text-xl font-bold text-selat-navy">
              Email atau kata sandi salah
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
              Isianmu tidak dihapus. Periksa huruf besar dan kecil pada kata
              sandi, lalu coba lagi.
            </Dialog.Description>
            <Dialog.Close asChild>
              <button
                type="button"
                className="selat-btn-primary mt-5 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                Coba lagi
              </button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Lupa Kata Sandi Info Dialog */}
      <Dialog.Root open={forgotOpen} onOpenChange={setForgotOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-selat-navy/30 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-selat-border bg-white p-7 shadow-xl focus:outline-none">
            <Dialog.Title className="text-lg font-bold text-selat-navy">
              Pemulihan akun operator fakultas
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-relaxed font-medium text-selat-muted">
              Demi keamanan akses kamera dan kebijakan ruang kampus, pemulihan
              kata sandi operator dilakukan melalui tim TI kampus atau pengelola
              utama SELAT Universitas Indonesia.
            </Dialog.Description>
            <Dialog.Close asChild>
              <button
                type="button"
                className="selat-btn-primary mt-5 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                Mengerti
              </button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
