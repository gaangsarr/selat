"use client";

import React from "react";
import { FileEdit, Globe, SlidersHorizontal } from "lucide-react";
import type { PublicationStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STYLE_MAP: Record<
  PublicationStatus,
  {
    label: string;
    className: string;
    Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  }
> = {
  draft: {
    label: "Draft",
    className: "border-[#CBD5E1] bg-[#EDF1F5] text-[#3D4A6A]",
    Icon: FileEdit,
  },
  configured: {
    label: "Configured",
    className: "border-[#9BCBEB] bg-[#EBF6FD] text-[#0A699E]",
    Icon: SlidersHorizontal,
  },
  published: {
    label: "Published",
    className: "border-[#A7DFC6] bg-[#E3F6EE] text-[#146343]",
    Icon: Globe,
  },
};

export function PublicationBadge({
  status,
  size = "md",
  className,
}: {
  status: PublicationStatus;
  size?: "sm" | "md";
  className?: string;
}) {
  const cfg = STYLE_MAP[status] ?? STYLE_MAP.published;
  const Icon = cfg.Icon;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border font-bold whitespace-nowrap",
        size === "sm"
          ? "px-2 py-0.5 text-[11px] leading-tight"
          : "px-2.5 py-1 text-xs leading-tight",
        cfg.className,
        className
      )}
    >
      <Icon
        className={size === "sm" ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0"}
        aria-hidden
      />
      <span>{cfg.label}</span>
    </span>
  );
}
