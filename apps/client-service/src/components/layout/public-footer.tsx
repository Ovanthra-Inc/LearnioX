"use client"

import Link from "next/link"
import { BrandLogo } from "@/components/layout/brand-logo"

export function PublicFooter() {
  return (
    <footer className="border-t border-border/80 bg-sidebar/50 py-10 text-xs text-muted-foreground mt-auto w-full">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" />
          <span className="hidden sm:inline text-muted-foreground/80">
            • Multi-Tenant Ed-Tech Operating System
          </span>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <Link href="/courses" className="hover:text-foreground transition-colors">
            Courses
          </Link>
          <Link href="/institution" className="hover:text-foreground transition-colors">
            Institutions
          </Link>
          <Link href="/pricing" className="hover:text-foreground transition-colors">
            Pricing
          </Link>
          <Link href="/tools" className="hover:text-foreground transition-colors">
            Tools Hub
          </Link>
          <a href="mailto:support@learniox.com" className="hover:text-foreground transition-colors">
            Support
          </a>
        </nav>

        <div className="text-[11px] text-muted-foreground/90">
          © {new Date().getFullYear()} Ovanthra Inc. All rights reserved.
        </div>
      </div>
    </footer>
  )
}
