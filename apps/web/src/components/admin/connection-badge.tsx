"use client";

import React from "react";
import { CheckCircle2, MinusCircle, Moon, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ConnectionStatus } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/language-context";
import { connectionStatusLabel, translateEngineLabel } from "@/lib/i18n/labels";

export function ConnectionBadge({
  status,
  label,
  agentId,
  className,
}: {
  status: ConnectionStatus;
  label?: string;
  agentId?: string | null;
  className?: string;
}) {
  const { language } = useLanguage();
  const text = label
    ? translateEngineLabel(label, language)
    : connectionStatusLabel(status, language);

  if (status === "terhubung") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#B8E8D4] bg-[#E3F6EE] px-2.5 py-1 text-xs font-semibold text-[#146343]",
          className
        )}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{text}</span>
        {agentId && (
          <span className="font-mono text-[11px] opacity-85">· {agentId}</span>
        )}
      </span>
    );
  }

  if (status === "tidur_terjadwal") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#BFE6FA] bg-[#EBF6FD] px-2.5 py-1 text-xs font-semibold text-[#0A699E]",
          className
        )}
      >
        <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{text}</span>
        {agentId && (
          <span className="font-mono text-[11px] opacity-85">· {agentId}</span>
        )}
      </span>
    );
  }

  if (status === "terputus") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#F8C6CA] bg-[#FDECEC] px-2.5 py-1 text-xs font-semibold text-[#B4232E]",
          className
        )}
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{text}</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#F7DC9C] bg-[#FFF4D6] px-2.5 py-1 text-xs font-semibold text-[#7A4E00]",
        className
      )}
    >
      <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{text}</span>
    </span>
  );
}
