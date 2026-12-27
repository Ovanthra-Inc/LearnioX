"use client"

import React from "react"
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { NotificationBell } from "@/components/layout/notification-bell"
import { NavUser } from "@/components/nav-user"
import { cn } from "@/lib/utils"

interface AppTopBarProps {
  title?: string
  left?: React.ReactNode
  actions?: React.ReactNode
  showNotifications?: boolean
  showDesktopTrigger?: boolean
  className?: string
}

export function AppTopBar({
  title,
  left,
  actions,
  showNotifications = true,
  showDesktopTrigger = false,
  className,
}: AppTopBarProps) {
  const { isMobile } = useSidebar()
  const showTrigger = showDesktopTrigger || isMobile

  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-background/85 px-4 sm:px-6 backdrop-blur-md",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {showTrigger && (
          <div className={showDesktopTrigger ? "flex items-center gap-2.5" : "md:hidden"}>
            <div className="flex items-center gap-2.5">
              <SidebarTrigger className="-ml-1 size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer" />
              {(title || left) && (
                <div className="hidden sm:block h-4 w-px shrink-0 bg-border/80" />
              )}
            </div>
          </div>
        )}
        {left}
        {!left && title && (
          <span className="truncate text-sm font-semibold text-foreground font-sans">
            {title}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {actions}
        {showNotifications && <NotificationBell />}
        <NavUser />
      </div>
    </header>
  )
}
