import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import { Toaster } from "sonner";
import { PortalShell } from "@/components/portal-shell";
import { SelatProvider } from "@/context/selat-context";
import { LanguageProvider } from "@/lib/i18n/language-context";
import { getServerLanguage } from "@/lib/i18n/server";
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

export async function generateMetadata(): Promise<Metadata> {
  const language = await getServerLanguage();
  if (language === "en") {
    return {
      title: "SELAT · Campus Study Space Occupancy",
      description:
        "See which campus study spaces still have room before you head out. Real-time, privacy-first occupancy monitoring for Indonesian campuses.",
    };
  }
  return {
    title: "SELAT · Platform Okupansi Ruang Belajar Kampus",
    description:
      "Cek ruang belajar kampus yang masih lega sebelum berangkat. Pemantauan okupansi real-time ramah privasi untuk kampus Indonesia.",
  };
}

const clarityProjectId = (
  process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID ?? "ztm2jjrfbk"
).trim();
const shouldLoadClarity =
  process.env.NODE_ENV === "production" && clarityProjectId.length > 0;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const language = await getServerLanguage();

  return (
    <html
      lang={language}
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-selat-canvas text-selat-navy antialiased">
        <LanguageProvider initialLanguage={language}>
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
        </LanguageProvider>
        {shouldLoadClarity ? (
          <Script id="microsoft-clarity" strategy="afterInteractive">
            {`
              (function(c,l,a,r,i,t,y){
                if (l.location.hostname === "localhost" || l.location.hostname === "127.0.0.1") return;
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
              })(window, document, "clarity", "script", ${JSON.stringify(clarityProjectId)});
            `}
          </Script>
        ) : null}
      </body>
    </html>
  );
}
