"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  ArrowRight,
  Cpu,
  KeyRound,
  Lock,
  Moon,
  Server,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";

type PrivacyViewTab = "lan" | "cloud";

const SAMPLE_PAYLOAD = `{
  "room_id": "55555555-5555-4555-8555-555555555501",
  "occupancy_count": 12,
  "captured_at": "2026-12-15T14:20:05+07:00",
  "camera_health": "ok",
  "source": "edge_agent"
}`;

export function PrivacyEdgeSimulator() {
  const [activeTab, setActiveTab] = useState<PrivacyViewTab>("lan");

  return (
    <section
      id="privasi-edge"
      aria-labelledby="heading-privasi-edge"
      className="mx-auto max-w-[1320px] px-4 py-12 sm:px-6 sm:py-16 lg:py-20"
    >
      <ScrollReveal>
        <div className="rounded-[28px] bg-[#16223F] px-5 py-8 text-white shadow-[0_20px_48px_-24px_rgba(22,34,63,0.45)] sm:px-9 sm:py-11 lg:px-12 lg:py-12">
        {/* Top Row: Heading + Interactive Layer Toggle */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h2
              id="heading-privasi-edge"
              className="text-2xl leading-[1.2] font-extrabold tracking-tight text-white sm:text-3xl"
            >
              Nol foto keluar dari jaringan kampus. Pengelola tetap pegang
              kendali penuh.
            </h2>
            <p className="mt-3 text-sm leading-relaxed font-medium text-[#D2E4F6] sm:text-base">
              SELAT dirancang agar mahasiswa merasa nyaman dan tim IT kampus
              tidak perlu menyewa server GPU cloud. Periksa batas data yang
              diproses di lokal vs yang dikirim ke server.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Pilih lapisan arsitektur privasi SELAT"
            className="inline-grid grid-cols-2 gap-1.5 self-start rounded-2xl bg-[#0E172C] p-1.5 ring-1 ring-white/15 lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "lan"}
              onClick={() => setActiveTab("lan")}
              className={cn(
                "min-h-[44px] cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition-colors sm:text-sm",
                activeTab === "lan"
                  ? "bg-[#38B6F5] text-[#081A2C]"
                  : "text-[#D2E4F6] hover:bg-white/10 hover:text-white"
              )}
            >
              Di dalam LAN kampus
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cloud"}
              onClick={() => setActiveTab("cloud")}
              className={cn(
                "min-h-[44px] cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition-colors sm:text-sm",
                activeTab === "cloud"
                  ? "bg-[#38B6F5] text-[#081A2C]"
                  : "text-[#D2E4F6] hover:bg-white/10 hover:text-white"
              )}
            >
              Yang keluar ke server
            </button>
          </div>
        </div>

        {/* Interactive Tab Panel */}
        <div
          role="tabpanel"
          aria-live="polite"
          className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_0.85fr]"
        >
          {activeTab === "lan" ? (
            <div
              key="lan"
              className="selat-animate-panel rounded-2xl border border-white/15 bg-[#0F1930] p-5 sm:p-6"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#7CCBF7]">
                <Cpu className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>SELAT Edge Agent (.exe) pada PC kantor di LAN kampus</span>
              </div>

              <ol className="mt-4 space-y-3.5 text-sm">
                <li className="flex gap-3 border-b border-white/10 pb-3.5">
                  <span className="font-mono text-xs font-bold text-[#7CCBF7]">
                    01
                  </span>
                  <div>
                    <p className="font-bold text-white">
                      Mengambil 1 frame snapshot RTSP/ONVIF secara lokal
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#C9DDF1]">
                      Kredensial dan alamat kamera CCTV tersimpan lokal di PC
                      kampus, tidak pernah diunggah ke server SELAT.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3 border-b border-white/10 pb-3.5">
                  <span className="font-mono text-xs font-bold text-[#7CCBF7]">
                    02
                  </span>
                  <div>
                    <p className="font-bold text-white">
                      Menghitung jumlah orang langsung di CPU biasa
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#C9DDF1]">
                      Model ONNX Runtime ringan terbundel di dalam file .exe
                      sehingga petugas tidak perlu memasang Python atau GPU
                      khusus.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-bold text-[#7CCBF7]">
                    03
                  </span>
                  <div>
                    <p className="font-bold text-white">
                      Nol file disimpan ke disk dan memori langsung dibersihkan
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#C9DDF1]">
                      Segera setelah angka didapat, array gambar di RAM ditimpa
                      nol (
                      <code className="font-mono text-[#7CCBF7]">
                        frame.fill(0)
                      </code>
                      ). Tidak ada rekaman video maupun foto wajah yang
                      disimpan.
                    </p>
                  </div>
                </li>
              </ol>
            </div>
          ) : (
            <div
              key="cloud"
              className="selat-animate-panel rounded-2xl border border-white/15 bg-[#0F1930] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-[#7CCBF7]">
                  <Server className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Contoh data HTTPS POST ke Server SELAT</span>
                </span>
                <span className="rounded-lg bg-[#1A2D4F] px-2.5 py-1 font-mono text-[11px] font-bold text-[#8CE6BD]">
                  0 byte gambar
                </span>
              </div>

              <pre className="mt-4 overflow-x-auto rounded-xl bg-[#091020] p-4 font-mono text-xs leading-relaxed text-[#E6F4FF] ring-1 ring-white/10">
                <code>{SAMPLE_PAYLOAD}</code>
              </pre>

              <p className="mt-3.5 text-xs leading-relaxed font-medium text-[#C9DDF1]">
                Server hanya menerima angka okupansi, stempel waktu, dan status
                kesehatan kamera melalui Kunci API Fakultas ber-hash SHA-256.
                Edge Agent bersifat hanya-baca terhadap daftar ruang sehingga
                tidak bisa membuat atau menghapus ruang secara sepihak.
              </p>
            </div>
          )}

          {/* Right Column: Governance Controls for Campus Operators */}
          <div className="flex flex-col justify-between gap-5 rounded-2xl border border-white/15 bg-white/[0.06] p-5 sm:p-6">
            <div className="space-y-4">
              <h3 className="text-base font-extrabold text-white sm:text-lg">
                Kendali khusus untuk Admin Fakultas
              </h3>

              <div className="flex items-start gap-3">
                <Lock
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#7CCBF7]"
                  aria-hidden="true"
                />
                <p className="text-xs leading-relaxed font-medium text-[#D2E4F6]">
                  <strong className="font-bold text-white">
                    Privasi per fakultas:
                  </strong>{" "}
                  aktifkan wajib verifikasi email kampus agar daftar ruang unit
                  Anda hanya tampil bagi sivitas sendiri (ditegakkan di Supabase
                  RLS).
                </p>
              </div>

              <div className="flex items-start gap-3">
                <Moon
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#7CCBF7]"
                  aria-hidden="true"
                />
                <p className="text-xs leading-relaxed font-medium text-[#D2E4F6]">
                  <strong className="font-bold text-white">
                    Tidur terjadwal otomatis:
                  </strong>{" "}
                  di luar jam buka ruang, Edge Agent berhenti mengirim dan
                  dashboard admin tidak memunculkan peringatan putus palsu.
                </p>
              </div>

              <div className="flex items-start gap-3">
                <KeyRound
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#7CCBF7]"
                  aria-hidden="true"
                />
                <p className="text-xs leading-relaxed font-medium text-[#D2E4F6]">
                  <strong className="font-bold text-white">
                    Satu Kunci API per fakultas:
                  </strong>{" "}
                  rotasi kunci satu klik langsung dari web admin dan pantau
                  tiket laporan mahasiswa di satu panel.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-white/15 pt-4">
              <Link
                href="/admin"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#38B6F5] px-4 py-2.5 text-sm font-bold text-[#071A2C] transition-colors hover:bg-[#5AC4F8]"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Buka Panel Admin Fakultas</span>
              </Link>
              <Link
                href="/kampus/ui"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/25 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <span>Lihat portal UI</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
      </ScrollReveal>
    </section>
  );
}
