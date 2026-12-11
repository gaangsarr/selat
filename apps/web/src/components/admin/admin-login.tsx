"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  ArrowLeft,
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
    <div className="flex min-h-screen flex-col justify-between bg-selat-canvas px-4 py-8">
      <div className="mx-auto w-full max-w-5xl">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-xs font-semibold text-selat-link transition-colors hover:bg-[#EBF6FD]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          <span>Kembali ke Portal Mahasiswa</span>
        </Link>
      </div>

      <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center py-8">
        <section
          aria-labelledby="admin-login-heading"
          className="selat-card rounded-2xl p-7 sm:p-10"
        >
          {/* Brand Lockup matching Figma A-00 (#406:4155) */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF6FD]">
              <Image
                src="/brand/selat-logo-mark.svg"
                alt="Logo SELAT"
                width={28}
                height={17}
                priority
              />
            </div>
            <div>
              <p className="text-lg font-extrabold tracking-tight text-selat-navy">
                SELAT
              </p>
              <p className="text-xs font-medium text-selat-muted">
                Panel operator kampus
              </p>
            </div>
          </div>

          <div className="mt-6">
            <h1
              id="admin-login-heading"
              className="text-2xl font-bold tracking-tight text-selat-navy"
            >
              Masuk sebagai operator
            </h1>
            <p className="mt-1.5 text-sm font-medium text-selat-muted">
              Akun operator dibuat oleh admin kampus untuk masing-masing
              fakultas atau unit pengelola ruang.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="admin-email"
                className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
              >
                Email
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
                  className="min-h-[46px] w-full rounded-[10px] border border-selat-border bg-white pr-4 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/70 focus:border-selat-action"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="mb-1.5 block text-[13px] font-semibold text-selat-navy"
              >
                Kata sandi
              </label>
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
                  className="min-h-[46px] w-full rounded-[10px] border border-selat-border bg-white pr-12 pl-10 text-base font-medium text-selat-navy placeholder:text-selat-subtle/70 focus:border-selat-action"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  className="absolute top-1/2 right-1.5 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-selat-muted hover:bg-selat-input hover:text-selat-navy"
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
              className="selat-btn-primary inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Memeriksa akun..." : "Masuk"}
            </button>
          </form>

          {/* Quick-fill Demo Admin Credentials Button */}
          <div className="mt-4 border-t border-[#EBF3FA] pt-4">
            <button
              type="button"
              onClick={handleFillDemo}
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EBF6FD] px-3.5 py-2 text-xs font-semibold text-[#0A699E] transition-colors hover:bg-[#DDF0FC]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Isi cepat akun demo Fasilkom UI</span>
            </button>

            <div className="mt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="min-h-[40px] cursor-pointer px-2 text-[13px] font-semibold text-selat-muted underline underline-offset-4 hover:text-selat-navy"
              >
                Lupa kata sandi
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="text-center text-xs font-medium text-selat-subtle">
        SELAT · Panel Tata Kelola Ruang Belajar Fakultas
      </footer>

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
