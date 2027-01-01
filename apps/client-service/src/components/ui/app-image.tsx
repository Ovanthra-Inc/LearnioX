"use client"

import * as React from "react"
import Image, { type ImageProps } from "next/image"

function normalizeSafeSrc(src?: string | null): string | null {
  if (typeof src !== "string") return null
  const trimmed = src.trim()
  if (!trimmed) return null
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed
  }
  return null
}

function shouldSkipOptimization(src: string): boolean {
  if (src.startsWith("data:") || src.startsWith("blob:")) {
    return true
  }
  const cleanPath = src.split(/[?#]/)[0].toLowerCase()
  if (cleanPath.endsWith(".svg")) {
    return true
  }
  if (src.startsWith("http://")) {
    try {
      const parsed = new URL(src)
      return parsed.hostname !== "localhost"
    } catch {
      return true
    }
  }
  return false
}

export interface AppImageProps extends Omit<ImageProps, "src" | "alt"> {
  src?: string | null
  alt?: string
  fallback?: React.ReactNode
}

export function AppImage({
  src,
  alt = "",
  fallback = null,
  fill,
  sizes,
  unoptimized,
  onError,
  ...props
}: AppImageProps) {
  const safeSrc = normalizeSafeSrc(src)
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)

  if (!safeSrc || failedSrc === safeSrc) {
    return <>{fallback}</>
  }

  return (
    <Image
      src={safeSrc}
      alt={alt}
      fill={fill}
      sizes={fill ? sizes || "100vw" : sizes}
      unoptimized={unoptimized ?? shouldSkipOptimization(safeSrc)}
      onError={(e) => {
        setFailedSrc(safeSrc)
        onError?.(e)
      }}
      {...props}
    />
  )
}
