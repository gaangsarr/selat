"use client";

import React from "react";
import {
  Camera,
  Cpu,
  Download,
  ExternalLink,
  FolderArchive,
  KeyRound,
  LifeBuoy,
  Monitor,
  Move,
  ShieldAlert,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/language-context";
import type { AdminOperatorSession } from "@/lib/types";

const DEFAULT_DOWNLOAD_URL =
  "https://github.com/gaangsarr/selat/releases/latest/download/SelatEdgeAgent-Windows-x64.zip";
const RELEASES_PAGE_URL =
  "https://github.com/gaangsarr/selat/releases/latest";

const AGENT_VERSION = "v1.1.1";
const AGENT_FILENAME = "SelatEdgeAgent-Windows-x64.zip";

interface AdminEdgeAgentPanelProps {
  admin: AdminOperatorSession;
  hasActiveKey: boolean;
  onGoToKeys: () => void;
}

export function AdminEdgeAgentPanel({
  admin,
  hasActiveKey,
  onGoToKeys,
}: AdminEdgeAgentPanelProps) {
  const { tr } = useLanguage();

  const downloadUrl =
    process.env.NEXT_PUBLIC_EDGE_AGENT_DOWNLOAD_URL?.trim() ||
    DEFAULT_DOWNLOAD_URL;

  const steps = [
    {
      num: "1",
      title: tr("Ekstrak berkas ZIP", "Extract the ZIP archive"),
      body: tr(
        `Klik kanan ${AGENT_FILENAME} lalu pilih Extract All. Jangan menjalankan .exe langsung dari dalam pratinjau arsip.`,
        `Right-click ${AGENT_FILENAME} and choose Extract All. Do not launch the .exe directly from inside the compressed preview.`
      ),
    },
    {
      num: "2",
      title: tr("Jalankan SelatEdgeAgent.exe", "Run SelatEdgeAgent.exe"),
      body: tr(
        "Buka folder hasil ekstrak dan klik dua kali SelatEdgeAgent.exe. Jika muncul jendela Windows SmartScreen, pilih More info lalu Run anyway. Konsol lokal terbuka otomatis di http://127.0.0.1:8765.",
        "Open the extracted folder and double-click SelatEdgeAgent.exe. If Windows SmartScreen appears, click More info and then Run anyway. The local console opens automatically at http://127.0.0.1:8765."
      ),
    },
    {
      num: "3",
      title: tr("Tempel Kunci API Fakultas", "Paste your Faculty API Key"),
      body: tr(
        `Buka tab Ruang & kunci API di panel ini, salin kunci milik ${admin.faculty.short_name}, lalu tempel pada menu Kunci API Fakultas di konsol Edge Agent.`,
        `Open the Rooms & API keys tab here, copy the active key for ${admin.faculty.short_name}, and paste it into the Faculty API Key menu inside Edge Agent.`
      ),
    },
    {
      num: "4",
      title: tr("Pasangkan ruang & kamera", "Pair rooms and cameras"),
      body: tr(
        "Pilih ruangan yang sudah didaftarkan di /admin, pilih webcam USB, OBS Virtual Camera, atau CCTV IP/Wi-Fi (RTSP/ONVIF) pada jaringan lokal yang sama, atur zona hitung (ROI) bila perlu, lalu klik Aktifkan Pemantauan.",
        "Pick a room registered in /admin, choose a USB webcam, OBS Virtual Camera, or IP/Wi-Fi CCTV (RTSP/ONVIF) on the same local network, draw an optional ROI counting zone, and click Activate Monitoring."
      ),
    },
  ];

  const notes = [
    {
      Icon: ShieldAlert,
      title: tr(
        "Peringatan Windows SmartScreen saat pertama dibuka",
        "Windows SmartScreen prompt on first launch"
      ),
      body: tr(
        "Aplikasi mandiri ini belum memakai sertifikat code-signing komersial. Pilih More info lalu Run anyway untuk melanjutkan.",
        "This standalone build does not use a commercial code-signing certificate yet. Click More info and then Run anyway to continue."
      ),
    },
    {
      Icon: Wifi,
      title: tr(
        "CCTV Wi-Fi (misalnya Tapo C200C) tidak terdeteksi otomatis",
        "Wi-Fi CCTV (such as Tapo C200C) is not auto-discovered"
      ),
      body: tr(
        "Pastikan PC dan CCTV berada di jaringan lokal / Wi-Fi 2,4 GHz yang sama tanpa Client Isolation, aktifkan Camera Account di aplikasi kamera, lalu sambungkan lewat opsi Merek CCTV (IP & Channel) dengan IP lokal kamera.",
        "Make sure the PC and camera share the same local network or 2.4 GHz Wi-Fi without Client Isolation, enable Camera Account in the camera app, then connect via CCTV Brand (IP & Channel) using the camera's local IP."
      ),
    },
    {
      Icon: Move,
      title: tr(
        "Kamera bergerak sendiri dan menggeser zona ROI",
        "Camera pans automatically and shifts the ROI zone"
      ),
      body: tr(
        "Matikan fitur Auto-Tracking / Motion Tracking di aplikasi kamera agar sudut pandang tetap stabil dan tutup tampilan live view di ponsel saat pengujian agar stream RTSP tidak rebutan.",
        "Turn off Auto-Tracking / Motion Tracking in the camera app so the viewing angle stays fixed, and close mobile live view while running so RTSP streams do not compete."
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header matching sibling SELAT admin panels */}
      <header className="flex max-w-4xl flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-selat-navy sm:text-[28px]">
            {tr("Unduh Edge Agent", "Download Edge Agent")}
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed font-normal text-selat-muted">
            {tr(
              "Aplikasi lokal Windows untuk menghubungkan CCTV atau webcam kampus milik",
              "Local Windows app to connect campus CCTV or webcams for"
            )}{" "}
            <strong className="font-bold text-selat-navy">
              {admin.faculty.name}
            </strong>{" "}
            {tr("ke SELAT tanpa GPU.", "to SELAT without a GPU.")}
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToKeys}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-selat-border bg-white px-4 py-2 text-xs font-semibold text-selat-link transition-colors hover:border-selat-border-strong hover:bg-[#EBF6FD]"
        >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {hasActiveKey
              ? tr("Lihat kunci API fakultas", "View faculty API key")
              : tr("Buat kunci API fakultas", "Create faculty API key")}
          </span>
        </button>
      </header>

      {/* Primary Download Card */}
      <section
        aria-labelledby="heading-unduh-edge-agent"
        className="selat-card max-w-4xl rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E2F4FD] text-[#0C7BB8]">
              <FolderArchive className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="heading-unduh-edge-agent"
                className="text-base font-bold text-selat-navy"
              >
                <span>SELAT Edge Agent</span>
                <span className="ml-2 inline-flex items-center rounded-full bg-[#EBF6FD] px-2 py-0.5 align-middle text-[11px] font-bold text-[#0A699E]">
                  {AGENT_VERSION}
                </span>
              </h2>
              <p className="mt-1 font-mono text-xs font-medium break-all text-selat-muted">
                {AGENT_FILENAME}
              </p>
              <p className="mt-2 max-w-xl text-[13px] leading-relaxed font-normal text-selat-muted">
                {tr(
                  "Paket mandiri siap pakai untuk komputer operator Windows 64-bit. Sudah membawa model deteksi kepala YOLO26n ONNX tanpa perlu memasang Python atau CUDA.",
                  "Standalone package for Windows 64-bit operator PCs. Includes the bundled YOLO26n ONNX head-detection model with no Python or CUDA installation required."
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-1.5 sm:w-[220px]">
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="selat-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tr("Unduh paket (.zip)", "Download package (.zip)")}</span>
            </a>
            <a
              href={RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 px-2 text-xs font-semibold text-selat-link hover:underline"
            >
              <span>
                {tr("Lihat halaman rilis GitHub", "View GitHub releases page")}
              </span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Concise Spec Row */}
        <dl className="mt-5 grid grid-cols-1 gap-4 rounded-2xl border border-[#EBF3FA] bg-[#F7FBFE] p-4 sm:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <Monitor
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0C7BB8]"
              aria-hidden="true"
            />
            <div>
              <dt className="text-xs font-semibold text-selat-muted">
                {tr("Sistem operasi", "Operating system")}
              </dt>
              <dd className="text-sm font-bold text-selat-navy">
                Windows 10 / 11 (64-bit)
              </dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Cpu
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0C7BB8]"
              aria-hidden="true"
            />
            <div>
              <dt className="text-xs font-semibold text-selat-muted">
                {tr("Kebutuhan perangkat", "Hardware requirement")}
              </dt>
              <dd className="text-sm font-bold text-selat-navy">
                {tr("CPU biasa, tanpa GPU (~114 MB)", "Standard CPU, no GPU (~114 MB)")}
              </dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[#146343]"
              aria-hidden="true"
            />
            <div>
              <dt className="text-xs font-semibold text-selat-muted">
                {tr("Privasi video", "Video privacy")}
              </dt>
              <dd className="text-sm font-bold text-selat-navy">
                {tr("0 foto ke disk, hapus RAM instan", "0 files to disk, instant RAM wipe")}
              </dd>
            </div>
          </div>
        </dl>
      </section>

      {/* Step-by-Step Setup Guide */}
      <section
        aria-labelledby="heading-panduan-pasang"
        className="selat-card max-w-4xl rounded-3xl p-5 sm:p-6"
      >
        <div className="flex items-center gap-2.5">
          <Camera className="h-4 w-4 text-[#0C7BB8]" aria-hidden="true" />
          <h2
            id="heading-panduan-pasang"
            className="text-base font-bold text-selat-navy"
          >
            {tr("Panduan pemasangan singkat", "Quick setup guide")}
          </h2>
        </div>

        <ol className="mt-4 divide-y divide-[#EBF3FA]">
          {steps.map((step) => (
            <li key={step.num} className="flex items-start gap-3.5 py-3.5 first:pt-1 last:pb-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EBF6FD] text-xs font-extrabold text-[#0A699E]">
                {step.num}
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-selat-navy">
                  {step.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed font-medium text-selat-muted sm:text-sm">
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Compact Troubleshooting Section */}
      <section
        aria-labelledby="heading-kendala-umum"
        className="selat-card max-w-4xl rounded-3xl p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF4D6] text-[#7A4E00]">
            <LifeBuoy className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="heading-kendala-umum"
              className="text-base font-bold text-selat-navy"
            >
              {tr("Catatan operasional & kendala umum", "Operational notes & troubleshooting")}
            </h2>
            <p className="mt-0.5 text-[13px] text-selat-muted">
              {tr(
                "Cek dulu bagian ini kalau Edge Agent tidak berjalan seperti biasa.",
                "Check here first if the Edge Agent is not behaving as expected."
              )}
            </p>
          </div>
        </div>

        <dl className="mt-5 space-y-2.5">
          {notes.map(({ Icon, title, body }) => (
            <div
              key={title}
              className="flex items-start gap-3 rounded-2xl border border-[#EBF3FA] bg-[#F7FBFE] p-4"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#0C7BB8] ring-1 ring-[#E2EEF7]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <dt className="text-sm font-bold text-selat-navy">{title}</dt>
                <dd className="mt-1 text-[13px] leading-relaxed text-selat-muted">
                  {body}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
