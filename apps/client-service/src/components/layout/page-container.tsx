import React from "react"
import { cn } from "@/lib/utils"

interface PageContainerProps extends React.ComponentProps<"div"> {
  size?: "narrow" | "medium" | "wide"
}

const SIZE_CLASSES = {
  narrow: "max-w-4xl",
  medium: "max-w-6xl",
  wide: "max-w-7xl",
} as const

export function PageContainer({
  size = "wide",
  className,
  children,
  ...props
}: PageContainerProps) {
  return (
    <div
      className={cn(
        "w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8",
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}
