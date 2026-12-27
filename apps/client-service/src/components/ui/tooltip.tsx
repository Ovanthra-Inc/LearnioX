"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"

interface TooltipProviderProps {
  children: React.ReactNode
  delayDuration?: number
}

function TooltipProvider({ children }: TooltipProviderProps) {
  return <>{children}</>
}

interface TooltipContextType {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  triggerRef: React.RefObject<HTMLDivElement | null>
}

const TooltipContext = React.createContext<TooltipContextType | null>(null)

interface TooltipProps extends React.ComponentProps<"div"> {
  children: React.ReactNode
}

function Tooltip({ children, className, ...props }: TooltipProps) {
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef<HTMLDivElement | null>(null)

  return (
    <TooltipContext.Provider value={{ open, setOpen, triggerRef }}>
      <div
        ref={triggerRef}
        className={cn("relative", className || "inline-flex")}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        {...props}
      >
        {children}
      </div>
    </TooltipContext.Provider>
  )
}

function TooltipTrigger({
  asChild,
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & { asChild?: boolean }) {
  if (asChild && React.isValidElement(children)) {
    return children
  }
  return (
    <div className={cn("inline-flex", className)} {...props}>
      {children}
    </div>
  )
}

function TooltipContent({
  className,
  side = "top",
  align = "center",
  hidden = false,
  children,
  style,
  ...props
}: React.ComponentProps<"div"> & {
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "center" | "end"
  hidden?: boolean
}) {
  const context = React.useContext(TooltipContext)
  const [coords, setCoords] = React.useState<{
    top: number
    left: number
    transform: string
  } | null>(null)

  React.useLayoutEffect(() => {
    if (!context?.open || hidden || !context.triggerRef.current) {
      setCoords(null)
      return
    }

    const updatePosition = () => {
      const el = context.triggerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const gap = 8
      const pad = 8
      const vw = window.innerWidth

      if (side === "right") {
        setCoords({
          top: rect.top + rect.height / 2,
          left: Math.min(vw - pad, rect.right + gap),
          transform: "translateY(-50%)",
        })
        return
      }
      if (side === "left") {
        setCoords({
          top: rect.top + rect.height / 2,
          left: Math.max(pad, rect.left - gap),
          transform: "translate(-100%, -50%)",
        })
        return
      }

      const centerX =
        align === "start"
          ? rect.left
          : align === "end"
            ? rect.right
            : rect.left + rect.width / 2
      const clampTransform =
        align === "start"
          ? "translateX(0)"
          : align === "end"
            ? "translateX(-100%)"
            : centerX < 72
              ? "translateX(0)"
              : centerX > vw - 72
                ? "translateX(-100%)"
                : "translateX(-50%)"
      const clampedLeft =
        clampTransform === "translateX(0)"
          ? Math.max(pad, rect.left)
          : clampTransform === "translateX(-100%)"
            ? Math.min(vw - pad, rect.right)
            : centerX

      setCoords({
        top: side === "bottom" ? rect.bottom + gap : rect.top - gap,
        left: clampedLeft,
        transform: side === "bottom" ? clampTransform : `${clampTransform} translateY(-100%)`,
      })
    }

    updatePosition()
    window.addEventListener("scroll", updatePosition, true)
    window.addEventListener("resize", updatePosition)
    return () => {
      window.removeEventListener("scroll", updatePosition, true)
      window.removeEventListener("resize", updatePosition)
    }
  }, [context, hidden, side, align])

  if (!context?.open || hidden || !coords || typeof document === "undefined") {
    return null
  }

  return createPortal(
    <div
      role="tooltip"
      data-slot="tooltip-content"
      style={{
        position: "fixed",
        top: coords.top,
        left: coords.left,
        transform: coords.transform,
        ...style,
      }}
      className={cn(
        "z-50 overflow-hidden rounded-md border border-border/80 bg-popover px-2.5 py-1 text-xs font-medium text-popover-foreground animate-in fade-in-0 zoom-in-95 pointer-events-none whitespace-nowrap shadow-md",
        className
      )}
      {...props}
    >
      {children}
    </div>,
    document.body
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
