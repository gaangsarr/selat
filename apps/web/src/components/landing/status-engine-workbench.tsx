"use client";

import React, { useState } from "react";
import { Clock, MapPin } from "lucide-react";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  OccupancyBar,
  ROOM_STATUS_CONFIG,
  SegmentedOccupancyMeter,
  StatusBadge,
} from "@/components/status-badge";
import type { RoomStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

interface StatusScenario {
  status: RoomStatus;
  count: number | null;
  capacity: number;
  pct: number | null;
  freshness: string;
  hoursLabel: string;
  ruleHeadline: string;
  ruleDetail: string;
}

const STATUS_SCENARIOS: StatusScenario[] = [
  {
    status: "Kosong",
    count: 0,
    capacity: 36,
    pct: 0,
    freshness: "Diperbarui 1 menit lalu",
    hoursLabel: "07.00 - 22.00 WIB",
    ruleHeadline: "0 orang terdeteksi pada jam buka",
    ruleDetail:
      "Ruang sedang beroperasi dan seluruh kursi masih tersedia. Cocok untuk belajar fokus atau diskusi sejak awal.",
  },
  {
    status: "Sepi",
    count: 12,
    capacity: 36,
    pct: 33,
    freshness: "Diperbarui 2 menit lalu",
    hoursLabel: "07.00 - 22.00 WIB",
    ruleHeadline: "Keterisian 1% sampai 49%",
    ruleDetail:
      "Ruang sudah mulai terisi namun masih banyak meja kosong. SELAT menempatkan ruang Kosong dan Sepi di urutan paling atas.",
  },
  {
    status: "Ramai",
    count: 25,
    capacity: 36,
    pct: 69,
    freshness: "Diperbarui 2 menit lalu",
    hoursLabel: "07.00 - 22.00 WIB",
    ruleHeadline: "Keterisian 50% sampai 84%",
    ruleDetail:
      "Sebagian besar kursi sudah terpakai. Masih bisa datang sendiri, namun untuk kerja kelompok lebih aman memilih ruang lain.",
  },
  {
    status: "Penuh",
    count: 34,
    capacity: 36,
    pct: 94,
    freshness: "Diperbarui 1 menit lalu",
    hoursLabel: "07.00 - 22.00 WIB",
    ruleHeadline: "Keterisian 85% atau lebih (dipatok maksimal 100%)",
    ruleDetail:
      "Hampir tidak ada kursi tersisa. Mahasiswa langsung diarahkan untuk memeriksa alternatif ruang sepi di fakultas terdekat.",
  },
  {
    status: "Tidak Ada Data Terkini",
    count: null,
    capacity: 36,
    pct: null,
    freshness: "Terakhir kirim 24 menit lalu",
    hoursLabel: "07.00 - 22.00 WIB",
    ruleHeadline: "Tidak ada angka baru lebih dari 15 menit saat jam buka",
    ruleDetail:
      "SELAT tidak menahan angka lama agar tetap terlihat aktif. Jika PC lokal terputus, portal jujur menampilkan Tidak Ada Data Terkini dan memberi peringatan di panel admin.",
  },
  {
    status: "Tutup",
    count: null,
    capacity: 36,
    pct: null,
    freshness: "Di luar jadwal operasional",
    hoursLabel: "Tutup hari ini / di luar jam buka",
    ruleHeadline: "Prioritas tertinggi: di luar jam buka atau Tutup Sementara",
    ruleDetail:
      "Saat ruang di luar jam operasional WIB, Edge Agent otomatis masuk mode tidur terjadwal sehingga tidak memicu peringatan palsu di panel admin.",
  },
];

export function StatusEngineWorkbench() {
  const [selectedStatus, setSelectedStatus] = useState<RoomStatus>("Sepi");

  const activeScenario =
    STATUS_SCENARIOS.find((s) => s.status === selectedStatus) ??
    STATUS_SCENARIOS[1];

  return (
    <section
      id="cara-kerja-status"
      aria-labelledby="heading-status-workbench"
      className="border-y border-[#D4E9F8] bg-white py-12 sm:py-16 lg:py-20"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <ScrollReveal className="max-w-2xl">
          <h2
            id="heading-status-workbench"
            className="text-2xl leading-[1.2] font-extrabold tracking-tight text-selat-navy sm:text-3xl"
          >
            Enam status ruang yang jujur terhadap jadwal dan kesegaran data
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed font-medium text-selat-muted sm:text-base">
            Pilih salah satu kondisi di bawah untuk melihat bagaimana mesin
            status SELAT menerjemahkan jumlah orang, jam buka WIB, dan status
            koneksi perangkat lokal.
          </p>
        </ScrollReveal>

        <ScrollReveal
          delayMs={80}
          className="mt-7 grid grid-cols-1 items-start gap-6 lg:grid-cols-[0.95fr_1.05fr] lg:gap-8"
        >
          {/* Interactive Status Selector Controls */}
          <div
            role="group"
            aria-label="Pilih skenario status ruang untuk disimulasikan"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {STATUS_SCENARIOS.map((item) => {
              const cfg = ROOM_STATUS_CONFIG[item.status];
              const active = item.status === selectedStatus;
              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => setSelectedStatus(item.status)}
                  aria-pressed={active}
                  className={cn(
                    "flex min-h-[60px] cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all",
                    active
                      ? `${cfg.bgClass} ${cfg.borderClass} ring-2 ring-[#0C7BB8]/25`
                      : "border-[#DCEEFB] bg-[#F9FCFF] hover:border-[#8CC9EE] hover:bg-white"
                  )}
                >
                  <div className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-extrabold text-selat-navy">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cfg.dotColor }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{cfg.label}</span>
                    </span>
                    <span className="mt-0.5 block pl-4.5 text-xs font-semibold text-selat-muted">
                      {cfg.shortLegend}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Simulated Room Card + Rule Explanation */}
          <div
            aria-live="polite"
            className="rounded-3xl border border-[#CBE4F8] bg-[#F7FBFE] p-5 sm:p-7"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-selat-subtle">
              <span>Simulasi tampilan kartu ruang</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{activeScenario.hoursLabel}</span>
              </span>
            </div>

            {/* Simulated Card Surface */}
            <div className="mt-3 rounded-2xl border border-[#DCEEFB] bg-white p-5 shadow-[0_6px_22px_-12px_rgba(30,43,79,0.12)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-extrabold text-selat-navy">
                    Contoh Ruang Belajar Kampus
                  </h3>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-selat-muted">
                    <MapPin
                      className="h-3.5 w-3.5 shrink-0 text-selat-subtle"
                      aria-hidden="true"
                    />
                    <span>Gedung Perpustakaan Lt 2 · Kapasitas 36 kursi</span>
                  </p>
                </div>
                <StatusBadge status={activeScenario.status} />
              </div>

              <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  {activeScenario.status === "Tutup" ? (
                    <p className="text-2xl font-extrabold text-selat-muted">
                      Sedang tutup
                    </p>
                  ) : activeScenario.count === null ? (
                    <p className="text-2xl font-extrabold text-selat-muted">
                      --{" "}
                      <span className="text-sm font-semibold text-selat-subtle">
                        / {activeScenario.capacity} orang
                      </span>
                    </p>
                  ) : (
                    <p className="text-2xl font-extrabold text-selat-navy sm:text-3xl">
                      {activeScenario.count} orang{" "}
                      <span className="text-sm font-semibold text-selat-muted">
                        / {activeScenario.capacity} ({activeScenario.pct}%)
                      </span>
                    </p>
                  )}
                </div>
                <span className="text-xs font-semibold text-selat-subtle">
                  {activeScenario.freshness}
                </span>
              </div>

              <OccupancyBar
                status={activeScenario.status}
                occupancyPct={activeScenario.pct}
                className="mt-3 h-2.5"
              />
              <SegmentedOccupancyMeter
                status={activeScenario.status}
                className="mt-2"
              />
            </div>

            {/* Why SELAT shows this status */}
            <div
              key={activeScenario.status}
              className="selat-animate-panel mt-4 rounded-2xl bg-white/80 p-4 ring-1 ring-[#DCEEFB]"
            >
              <p className="text-sm font-extrabold text-selat-navy">
                {activeScenario.ruleHeadline}
              </p>
              <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted sm:text-sm">
                {activeScenario.ruleDetail}
              </p>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
