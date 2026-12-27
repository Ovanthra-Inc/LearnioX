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
  const contentRef = React.useRef<HTMLDivElement>(null)
  const [coords, setCoords] = React.useState<{ top: number; left: number } | null>(null)
  const open = context?.open
  const triggerRef = context?.triggerRef

  React.useLayoutEffect(() => {
    if (!open || hidden || !triggerRef?.current) {
      setCoords(null)
      return
    }

    const updatePosition = () => {
      const el = triggerRef.current
      const content = contentRef.current
      if (!el || !content) return
      const rect = el.getBoundingClientRect()
      const gap = 8
      const pad = 8
      const width = content.offsetWidth
      const height = content.offsetHeight
      let left = align === "start" ? rect.left : align === "end" ? rect.right - width : rect.left + (rect.width - width) / 2
      let top = side === "bottom" ? rect.bottom + gap : rect.top - gap - height
      if (side === "left" || side === "right") {
        left = side === "right" ? rect.right + gap : rect.left - gap - width
        top = rect.top + (rect.height - height) / 2
      }
      setCoords({
        left: Math.max(pad, Math.min(left, window.innerWidth - width - pad)),
        top: Math.max(pad, Math.min(top, window.innerHeight - height - pad)),
      })
    }

    updatePosition()
    window.addEventListener("scroll", updatePosition, true)
    window.addEventListener("resize", updatePosition)
    return () => {
      window.removeEventListener("scroll", updatePosition, true)
      window.removeEventListener("resize", updatePosition)
    }
  }, [open, triggerRef, hidden, side, align])

  if (!open || hidden || typeof document === "undefined") {
    return null
  }

  return createPortal(
    <div
      ref={contentRef}
      role="tooltip"
      data-slot="tooltip-content"
      style={{
        position: "fixed",
        top: coords?.top ?? 0,
        left: coords?.left ?? 0,
        visibility: coords ? "visible" : "hidden",
        maxWidth: "calc(100vw - 16px)",
        ...style,
      }}
      className={cn(
        "z-50 overflow-hidden rounded-md border border-border/80 bg-popover px-2.5 py-1 text-xs font-medium text-popover-foreground animate-in fade-in-0 zoom-in-95 pointer-events-none break-words shadow-md",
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
