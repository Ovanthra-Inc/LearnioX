"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { AppImage } from "@/components/ui/app-image"

function Avatar({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="avatar"
      className={cn(
        "relative flex size-8 shrink-0 overflow-hidden rounded-full",
        className
      )}
      {...props}
    />
  )
}

function AvatarImage({
  className,
  src,
  alt = "",
  ...props
}: Omit<React.ComponentProps<"img">, "src"> & { src?: string | null }) {
  return (
    <AppImage
      data-slot="avatar-image"
      src={src}
      alt={alt}
      fill
      sizes="48px"
      className={cn("aspect-square size-full object-cover", className)}
      {...(props as any)}
    />
  )
}

function AvatarFallback({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="avatar-fallback"
      className={cn(
        "flex size-full items-center justify-center rounded-full bg-muted font-medium text-xs text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export { Avatar, AvatarImage, AvatarFallback }
