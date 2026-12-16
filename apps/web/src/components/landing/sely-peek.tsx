"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

interface SelyPeekProps {
  side: "left" | "right";
  src?: string;
  width?: number;
  height?: number;
  restRotateClass: string;
  delayMs?: number;
  className?: string;
}

export function SelyPeek({
  side,
  src = "/brand/sely-terbang.svg",
  width = 241,
  height = 268,
  restRotateClass,
  delayMs = 0,
  className,
}: SelyPeekProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -32px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hiddenShift =
    side === "left" ? "-translate-x-10 rotate-0" : "translate-x-10 rotate-0";

  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={
        delayMs > 0
          ? { transitionDelay: `${visible ? delayMs : 0}ms` }
          : undefined
      }
      className={cn(
        "pointer-events-none absolute z-0 select-none transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] motion-reduce:translate-x-0 motion-reduce:opacity-100 motion-reduce:transition-none",
        visible
          ? cn("translate-x-0 opacity-100", restRotateClass)
          : cn("opacity-0", hiddenShift),
        className
      )}
    >
      <Image
        src={src}
        alt=""
        width={width}
        height={height}
        className="h-auto w-full drop-shadow-[0_10px_18px_rgba(10,105,158,0.14)]"
      />
    </div>
  );
}
