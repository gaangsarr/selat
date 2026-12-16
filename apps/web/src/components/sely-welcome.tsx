"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { useSelat } from "@/context/selat-context";
import { useLanguage } from "@/lib/i18n/language-context";

export function SelyWelcomeOverlay() {
  const { showWelcome, dismissWelcome } = useSelat();
  const { tr } = useLanguage();
  const [phase, setPhase] = useState<1 | 2>(1);

  useEffect(() => {
    if (!showWelcome) {
      setPhase(1);
      return;
    }

    const phaseTimer = window.setTimeout(() => {
      setPhase(2);
    }, 1350);

    const endTimer = window.setTimeout(() => {
      dismissWelcome();
    }, 2800);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        dismissWelcome();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(phaseTimer);
      window.clearTimeout(endTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [dismissWelcome, showWelcome]);

  return (
    <AnimatePresence>
      {showWelcome && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={tr("Sambutan Sely", "Welcome from Sely")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#E4F3FE]/92 px-6 backdrop-blur-sm"
        >
          <div className="absolute top-5 right-5 sm:top-8 sm:right-10">
            <button
              type="button"
              onClick={dismissWelcome}
              className="inline-flex min-h-[44px] min-w-[76px] cursor-pointer items-center justify-center rounded-xl border border-selat-border bg-white/90 px-4 py-2 text-sm font-semibold text-selat-link shadow-xs transition-colors hover:bg-white hover:text-selat-action-hover"
            >
              {tr("Lewati", "Skip")}
            </button>
          </div>

          <div className="flex max-w-sm flex-col items-center text-center">
            <motion.div
              key={phase}
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.24, ease: "easeOut" }}
              className="mb-4 rounded-2xl border border-selat-border bg-white px-5 py-3.5 shadow-[0_10px_28px_-4px_rgba(61,148,219,0.18)]"
            >
              <p className="text-xl font-extrabold text-selat-navy sm:text-[22px]">
                {phase === 1 ? tr("Halo!", "Hi there!") : tr("Selamat datang", "Welcome")}
              </p>
              <p className="mt-0.5 text-sm font-medium text-selat-muted">
                {phase === 1
                  ? tr(
                      "Aku Sely, teman cari ruang belajarmu",
                      "I'm Sely, your study-space buddy"
                    )
                  : tr(
                      "Yuk cari ruang yang masih lega",
                      "Let's find a room with space to spare"
                    )}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
            >
              <Image
                src={
                  phase === 1
                    ? "/brand/sely-lambai.svg"
                    : "/brand/sely-senyum.svg"
                }
                alt={tr("Maskot Sely menyapa", "Sely the mascot waving hello")}
                width={200}
                height={218}
                priority
              />
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
