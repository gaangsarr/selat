import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import { PortalShell } from "@/components/portal-shell";
import { SelatProvider } from "@/context/selat-context";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  style: ["normal", "italic"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SELAT · Platform Okupansi Ruang Belajar Kampus",
  description:
    "Cek ruang belajar kampus yang masih lega sebelum berangkat. Pemantauan okupansi real-time ramah privasi untuk kampus Indonesia.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-selat-canvas text-selat-navy antialiased">
        <SelatProvider>
          <PortalShell>{children}</PortalShell>
          <Toaster
            position="bottom-center"
            toastOptions={{
              className:
                "!rounded-2xl !border !border-[#BFE6FA] !bg-white !text-[#1E2B4F] !font-sans !shadow-lg",
            }}
          />
        </SelatProvider>
      </body>
    </html>
  );
}
