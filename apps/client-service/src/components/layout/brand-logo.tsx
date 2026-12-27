"use client"

import React from "react"
import { cn } from "@/lib/utils"

interface BrandLogoProps {
  size?: "sm" | "md"
  showWordmark?: boolean
  hideWordmarkOnXs?: boolean
  className?: string
}

export function BrandLogo({
  size = "md",
  showWordmark = true,
  hideWordmarkOnXs = false,
  className,
}: BrandLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2 select-none", className)}>
      <span
        className={cn(
          "flex aspect-square items-center justify-center rounded-lg bg-primary text-primary-foreground font-black shadow-xs transition-transform group-hover:scale-105",
          size === "sm" ? "size-7 text-[11px]" : "size-8 text-xs"
        )}
      >
        LX
      </span>
      {showWordmark && (
        <span
          className={cn(
            "truncate font-bold font-sans tracking-tight text-foreground",
            size === "sm" ? "text-base" : "text-lg",
            hideWordmarkOnXs && "hidden min-[420px]:inline"
          )}
        >
          Learnio<span className="text-primary">X</span>
        </span>
      )}
    </span>
  )
}
