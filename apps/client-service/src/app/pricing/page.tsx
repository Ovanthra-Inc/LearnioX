"use client"

import React, { useState } from "react"
import Link from "next/link"
import { AppSidebar } from "@/components/app-sidebar"
import { NavUser } from "@/components/nav-user"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import {
  Check,
  X,
  Sparkles,
  Zap,
  Shield,
  HelpCircle,
  ArrowRight,
  TrendingUp,
  Cpu,
  Layers,
  Video,
  Users,
  Award,
  Globe,
  Radio,
  Building2,
  DollarSign,
  ChevronDown,
  ChevronUp,
} from "lucide-react"
import { usePlatformPlans } from "@/hooks/useSubscription"
import { cn } from "@/lib/utils"

export default function PricingPage() {
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "YEARLY">("YEARLY")
  const [monthlyRevenue, setMonthlyRevenue] = useState<number>(5000)
  const [openFaq, setOpenFaq] = useState<number | null>(null)

  const { data: plans, isLoading } = usePlatformPlans()

  // Competitor comparison calculations based on monthly creator revenue
  const teachableCost = Math.round(159 + monthlyRevenue * 0.05) // $159/mo + 5% fees
  const kajabiCost = 199 // $199/mo flat
  const learnioxScaleCost = billingCycle === "YEARLY" ? 159 : 199 // 0% fees!
  const netMonthlySavings = Math.max(0, teachableCost - learnioxScaleCost)

  const faqs = [
    {
      q: "How does the 0% transaction fee work on Academy Scale?",
      a: "On our Academy Scale and Enterprise plans, LearnioX takes 0% commission on any student course purchases or membership sales. You only pay standard Stripe or Razorpay credit card processing fees (~2.9% + 30¢), keeping 100% of your net profits.",
    },
    {
      q: "Can I upgrade, downgrade, or cancel at any time?",
      a: "Yes. Upgrades take effect immediately with pro-rated billing. Downgrades or cancellations schedule your plan to remain active until the end of your prepaid billing period without surprise charges.",
    },
    {
      q: "What happens if I exceed my AI Assessment or Whisper transcription limits?",
      a: "Your existing courses and live classrooms will never be interrupted. If you exceed monthly AI limits, you can easily purchase on-demand credit packs or seamlessly upgrade to the next tier directly in your Studio.",
    },
    {
      q: "How is video storage and streaming billed?",
      a: "All video hosting is powered by our high-performance Cloudflare R2 infrastructure with zero bandwidth egress penalties. Even if a million students stream your lessons, you never pay bandwidth overage fees.",
    },
    {
      q: "Can I use my own custom domain (e.g. academy.mybrand.com)?",
      a: "Yes! Custom domain routing and automated SSL certificates are included out of the box in our Academy Scale and Enterprise tiers.",
    },
  ]

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="bg-background text-foreground min-h-screen flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center justify-between border-b border-border/40 bg-background/80 px-6 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2 text-sm font-semibold tracking-wide">
              <Building2 className="h-4 w-4 text-primary" />
              <span>LEARNIOX</span>
              <span className="text-muted-foreground text-xs uppercase px-1.5 py-0.5 border border-border rounded">
                Operating System
              </span>
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/institution?action=create"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
            >
              Start Academy
            </Link>
            <NavUser />
          </div>
        </header>

        {/* Hero Section */}
        <section className="relative px-6 py-16 sm:py-24 text-center max-w-5xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-primary/30 bg-primary/10 text-primary text-xs font-medium uppercase tracking-widest mb-6">
            <Sparkles className="h-3.5 w-3.5" />
            Predictable SaaS Economics &bull; Zero Hidden Margins
          </div>
          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-foreground">
            Simple, Transparent Pricing <br />
            <span className="bg-gradient-to-r from-primary via-indigo-400 to-sky-400 bg-clip-text text-transparent">
              Built for Autonomous Academies
            </span>
          </h1>
          <p className="mt-6 text-lg sm:text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed">
            Everything you need to launch, scale, and automate an institution. Course hosting, live WebRTC classrooms, AI quiz generation, and student communities — all in one operating system.
          </p>

          {/* Billing Cycle Switch */}
          <div className="mt-10 flex items-center justify-center gap-3">
            <button
              onClick={() => setBillingCycle("MONTHLY")}
              className={cn(
                "px-5 py-2 text-xs font-semibold uppercase tracking-wider transition-all",
                billingCycle === "MONTHLY"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              )}
            >
              Monthly Billing
            </button>
            <button
              onClick={() => setBillingCycle("YEARLY")}
              className={cn(
                "relative px-5 py-2 text-xs font-semibold uppercase tracking-wider transition-all",
                billingCycle === "YEARLY"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              )}
            >
              Annual Billing
              <span className="absolute -top-3 -right-3 bg-emerald-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow">
                SAVE 20%
              </span>
            </button>
          </div>
        </section>

        {/* Pricing Cards Grid */}
        <section className="px-6 pb-20 max-w-7xl mx-auto w-full">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* 1. Free Starter */}
            <div className="flex flex-col justify-between border border-border/80 bg-card p-6 rounded-xl relative shadow-xs">
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-2">
                  Launch Tier
                </div>
                <h3 className="text-xl font-bold">Free Starter</h3>
                <p className="text-xs text-muted-foreground mt-2 min-h-[36px]">
                  Zero upfront cost. Perfect for launching your first course or testing the waters.
                </p>
                <div className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl font-extrabold tracking-tight">$0</span>
                  <span className="text-xs font-mono text-muted-foreground">/forever</span>
                </div>
                <div className="mt-2 text-xs text-amber-600 dark:text-amber-400 font-medium">
                  + 10% platform transaction fee
                </div>

                <div className="border-t border-border/40 my-6" />

                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>1</strong> Published Course</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>5 GB</strong> High-Speed Storage</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>50</strong> AI Quiz Generations/mo</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>15 mins</strong> Whisper STT Audio</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>1</strong> Discord-Style Channel</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>1</strong> Admin Faculty Seat</span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <X className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                    <span>Live Classroom Rooms</span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <X className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                    <span>Automations Engine</span>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <Link
                  href="/register"
                  className="w-full inline-flex justify-center items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold uppercase tracking-wider border border-border hover:bg-accent transition-colors"
                >
                  Get Started Free
                </Link>
              </div>
            </div>

            {/* 2. Creator Pro */}
            <div className="flex flex-col justify-between border border-border/80 bg-card p-6 rounded-xl relative shadow-xs">
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-2">
                  Growth Tier
                </div>
                <h3 className="text-xl font-bold">Creator Pro</h3>
                <p className="text-xs text-muted-foreground mt-2 min-h-[36px]">
                  For creators scaling with live classes, automated workflows, and AI assessments.
                </p>
                <div className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl font-extrabold tracking-tight">
                    ${billingCycle === "YEARLY" ? "39" : "49"}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground">
                    /mo {billingCycle === "YEARLY" && "(billed $468/yr)"}
                  </span>
                </div>
                <div className="mt-2 text-xs text-indigo-600 dark:text-indigo-300 font-medium">
                  + 2.5% platform transaction fee
                </div>

                <div className="border-t border-border/40 my-6" />

                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>10</strong> Published Courses</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>50 GB</strong> Cloud Storage</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>500</strong> AI Quiz Generations/mo</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>120 mins</strong> Whisper Audio STT</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>25-Seat</strong> Live Virtual Classroom</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>5</strong> Community Channels</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>2</strong> Team Faculty Seats</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Automations Engine Enabled</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Custom Verifiable Certificates</span>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <Link
                  href="/institution?action=create&tier=PRO"
                  className="w-full inline-flex justify-center items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
                >
                  Choose Creator Pro
                </Link>
              </div>
            </div>

            {/* 3. Academy Scale (POPULAR / BEST VALUE) */}
            <div className="flex flex-col justify-between border-2 border-primary bg-primary/5 p-6 rounded-xl relative shadow-xl shadow-primary/10">
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-primary text-primary-foreground text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 shadow">
                Most Popular &bull; 0% Fees
              </div>
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-primary mb-2 mt-1">
                  Institution Tier
                </div>
                <h3 className="text-xl font-bold">Academy Scale</h3>
                <p className="text-xs text-muted-foreground mt-2 min-h-[36px]">
                  Full-featured institution operating system with 0% transaction fees, custom domain, and white-label branding.
                </p>
                <div className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl font-extrabold tracking-tight">
                    ${billingCycle === "YEARLY" ? "159" : "199"}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground">
                    /mo {billingCycle === "YEARLY" && "(billed $1,908/yr)"}
                  </span>
                </div>
                <div className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                  <Zap className="h-3.5 w-3.5" />
                  0% PLATFORM TRANSACTION FEES
                </div>

                <div className="border-t border-primary/20 my-6" />

                <div className="space-y-3 text-xs font-medium">
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>UNLIMITED</strong> Published Courses</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>500 GB</strong> Cloud Video Storage</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>3,000</strong> AI Quiz Generations/mo</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>Autonomous AI Setup Agent</strong></span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>600 mins</strong> Whisper Audio STT</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>100-Seat</strong> Live Virtual Classroom</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>Unlimited</strong> Community Channels</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>10</strong> Team Faculty Seats</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>Custom Domain</strong> (youracademy.com)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>White-Label</strong> Branding & Theme</span>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <Link
                  href="/institution?action=create&tier=SCALE"
                  className="w-full inline-flex justify-center items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shadow-lg"
                >
                  Scale My Academy
                </Link>
              </div>
            </div>

            {/* 4. Enterprise Custom */}
            <div className="flex flex-col justify-between border border-border/80 bg-card p-6 rounded-xl relative shadow-xs">
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-sky-600 dark:text-sky-400 mb-2">
                  Enterprise Tier
                </div>
                <h3 className="text-xl font-bold">Enterprise</h3>
                <p className="text-xs text-muted-foreground mt-2 min-h-[36px]">
                  Bespoke scale for universities, large coaching networks, and edtech publishers.
                </p>
                <div className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl font-extrabold tracking-tight">
                    ${billingCycle === "YEARLY" ? "499" : "599"}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground">
                    /mo {billingCycle === "YEARLY" && "(billed $5,988/yr)"}
                  </span>
                </div>
                <div className="mt-2 text-xs text-sky-600 dark:text-sky-400 font-medium">
                  0% Fees &bull; 99.99% Uptime SLA
                </div>

                <div className="border-t border-border/40 my-6" />

                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>UNLIMITED</strong> Published Courses</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>2 TB+</strong> Dedicated Video Storage</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>15,000</strong> AI Assessment Quotas</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>2,500 mins</strong> Whisper Audio STT</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>500-Seat</strong> Live Classroom Hubs</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span><strong>Unlimited</strong> Faculty Seats</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Dedicated Technical Account Manager</span>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <Link
                  href="/institution?action=create&tier=ENTERPRISE"
                  className="w-full inline-flex justify-center items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold uppercase tracking-wider border border-border hover:bg-accent transition-colors"
                >
                  Contact Sales
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive ROI Calculator Section */}
        <section className="px-6 py-16 bg-muted/20 border-y border-border/40">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-primary mb-2">
                <DollarSign className="h-3.5 w-3.5" />
                FinOps ROI Calculator
              </div>
              <h2 className="text-3xl font-bold tracking-tight">
                Calculate Your Real Net Savings
              </h2>
              <p className="text-sm text-muted-foreground mt-2">
                Legacy course platforms take heavy percentage cuts or charge extra for live rooms and communities. See how much LearnioX saves your business:
              </p>
            </div>

            <div className="rounded-xl bg-card border border-border/80 p-6 sm:p-8 shadow-xs">
              <div className="space-y-4">
                <div className="flex justify-between items-center text-sm font-semibold">
                  <span>Your Projected Monthly Course & Membership Revenue:</span>
                  <span className="text-lg font-mono text-primary font-bold">
                    ${monthlyRevenue.toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min="500"
                  max="50000"
                  step="500"
                  value={monthlyRevenue}
                  onChange={(e) => setMonthlyRevenue(Number(e.target.value))}
                  className="w-full h-2 bg-muted rounded-none appearance-none cursor-pointer accent-primary"
                />
                <div className="flex justify-between text-[11px] text-muted-foreground font-mono">
                  <span>$500/mo</span>
                  <span>$10,000/mo</span>
                  <span>$25,000/mo</span>
                  <span>$50,000+/mo</span>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6 text-center border-t border-border/40 pt-6">
                <div className="p-4 bg-muted/30 border border-border/40">
                  <div className="text-xs text-muted-foreground uppercase font-mono">Teachable Pro</div>
                  <div className="text-2xl font-bold mt-1 text-destructive font-mono">
                    ${teachableCost.toLocaleString()}
                    <span className="text-xs text-muted-foreground">/mo</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1">($159 plan + 5% fee)</div>
                </div>

                <div className="p-4 bg-muted/30 border border-border/40">
                  <div className="text-xs text-muted-foreground uppercase font-mono">Kajabi Growth</div>
                  <div className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400 font-mono">
                    ${kajabiCost}
                    <span className="text-xs text-muted-foreground">/mo</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1">(Cap of 15 products)</div>
                </div>

                <div className="p-4 rounded-lg bg-primary/10 border-2 border-primary">
                  <div className="text-xs text-primary uppercase font-mono font-bold">LearnioX Scale</div>
                  <div className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400 font-mono">
                    ${learnioxScaleCost}
                    <span className="text-xs text-muted-foreground">/mo</span>
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mt-1">
                    0% TRANSACTION FEE
                  </div>
                </div>
              </div>

              <div className="mt-6 rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3">
                  <TrendingUp className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                      You save ~${netMonthlySavings.toLocaleString()}/month ($
                      {(netMonthlySavings * 12).toLocaleString()}/year) with LearnioX
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Plus unlimited courses, live WebRTC rooms, AI quiz generator, and community channels included.
                    </div>
                  </div>
                </div>
                <Link
                  href="/institution?action=create&tier=SCALE"
                  className="rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider bg-emerald-600 text-white hover:bg-emerald-500 transition-colors"
                >
                  Start Saving Now
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Master Entitlement Comparison Matrix */}
        <section className="px-6 py-16 max-w-7xl mx-auto w-full">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold tracking-tight">
              Compare Plan Capabilities & Entitlements
            </h2>
            <p className="text-sm text-muted-foreground mt-2">
              Every detail is engineered for maximum creator autonomy and zero vendor lock-in.
            </p>
          </div>

          <div className="border border-border/60 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-muted/40 border-b border-border/60">
                  <th className="p-4 font-semibold uppercase tracking-wider text-muted-foreground">Capability / Feature</th>
                  <th className="p-4 font-semibold uppercase tracking-wider text-center">Starter</th>
                  <th className="p-4 font-semibold uppercase tracking-wider text-center">Creator Pro</th>
                  <th className="p-4 font-semibold uppercase tracking-wider text-center bg-primary/10 text-primary">Academy Scale</th>
                  <th className="p-4 font-semibold uppercase tracking-wider text-center">Enterprise</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-mono">
                {/* Section: Catalog */}
                <tr className="bg-muted/10 font-sans">
                  <td colSpan={5} className="p-3 font-bold text-xs uppercase tracking-wider text-muted-foreground">
                    Content & Catalog
                  </td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Published Course Limit</td>
                  <td className="p-4 text-center">1 Course</td>
                  <td className="p-4 text-center">10 Courses</td>
                  <td className="p-4 text-center bg-primary/5 text-emerald-600 dark:text-emerald-400 font-bold">Unlimited</td>
                  <td className="p-4 text-center font-bold">Unlimited</td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Cloud Media Storage (R2 $0 Egress)</td>
                  <td className="p-4 text-center">5 GB</td>
                  <td className="p-4 text-center">50 GB</td>
                  <td className="p-4 text-center bg-primary/5 text-primary font-bold">500 GB</td>
                  <td className="p-4 text-center font-bold">2 TB+</td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Platform Transaction Fee</td>
                  <td className="p-4 text-center text-amber-600 dark:text-amber-400 font-bold">10%</td>
                  <td className="p-4 text-center">2.5%</td>
                  <td className="p-4 text-center bg-primary/5 text-emerald-600 dark:text-emerald-400 font-bold">0%</td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold">0%</td>
                </tr>

                {/* Section: AI Intelligence */}
                <tr className="bg-muted/10 font-sans">
                  <td colSpan={5} className="p-3 font-bold text-xs uppercase tracking-wider text-muted-foreground">
                    AI Intelligence & Whisper
                  </td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">AI Quiz & Assessment Generations</td>
                  <td className="p-4 text-center">50 / month</td>
                  <td className="p-4 text-center">500 / month</td>
                  <td className="p-4 text-center bg-primary/5 text-primary font-bold">3,000 / month</td>
                  <td className="p-4 text-center font-bold">15,000 / month</td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Whisper Speech-to-Text Audio Transcription</td>
                  <td className="p-4 text-center">15 mins / mo</td>
                  <td className="p-4 text-center">120 mins / mo</td>
                  <td className="p-4 text-center bg-primary/5 text-primary font-bold">600 mins / mo</td>
                  <td className="p-4 text-center font-bold">2,500 mins / mo</td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Autonomous Institution AI Setup Agent</td>
                  <td className="p-4 text-center text-muted-foreground/40"><X className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-muted-foreground/40"><X className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center bg-primary/5 text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                </tr>

                {/* Section: Live & Community */}
                <tr className="bg-muted/10 font-sans">
                  <td colSpan={5} className="p-3 font-bold text-xs uppercase tracking-wider text-muted-foreground">
                    Virtual Classrooms & Community
                  </td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Live Virtual Classroom Room Capacity</td>
                  <td className="p-4 text-center text-muted-foreground/40">—</td>
                  <td className="p-4 text-center">25 Seats</td>
                  <td className="p-4 text-center bg-primary/5 text-primary font-bold">100 Seats</td>
                  <td className="p-4 text-center font-bold">500 Seats</td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Discord-Style Community Channels</td>
                  <td className="p-4 text-center">1 Channel</td>
                  <td className="p-4 text-center">5 Channels</td>
                  <td className="p-4 text-center bg-primary/5 text-emerald-600 dark:text-emerald-400 font-bold">Unlimited</td>
                  <td className="p-4 text-center font-bold">Unlimited</td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Team Faculty Seats & RBAC</td>
                  <td className="p-4 text-center">1 Seat</td>
                  <td className="p-4 text-center">2 Seats</td>
                  <td className="p-4 text-center bg-primary/5 text-primary font-bold">10 Seats</td>
                  <td className="p-4 text-center font-bold">Unlimited</td>
                </tr>

                {/* Section: Branding & Infrastructure */}
                <tr className="bg-muted/10 font-sans">
                  <td colSpan={5} className="p-3 font-bold text-xs uppercase tracking-wider text-muted-foreground">
                    Branding & Automation
                  </td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Custom Domain (academy.yourdomain.com)</td>
                  <td className="p-4 text-center text-muted-foreground/40"><X className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-muted-foreground/40"><X className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center bg-primary/5 text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">White-Label Branding (Remove LearnioX Badge)</td>
                  <td className="p-4 text-center text-muted-foreground/40"><X className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-muted-foreground/40"><X className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center bg-primary/5 text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                </tr>
                <tr>
                  <td className="p-4 font-sans font-medium">Operational Automations Engine</td>
                  <td className="p-4 text-center text-muted-foreground/40"><X className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center bg-primary/5 text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold"><Check className="h-4 w-4 mx-auto" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQs */}
        <section className="px-6 py-16 bg-muted/10 border-t border-border/40">
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-10">
              <h2 className="text-2xl font-bold tracking-tight">Frequently Asked Questions</h2>
              <p className="text-xs text-muted-foreground mt-2">
                Clear answers regarding subscription tiers, payment processing, and limits.
              </p>
            </div>

            <div className="space-y-4">
              {faqs.map((faq, idx) => {
                const isOpen = openFaq === idx
                return (
                  <div key={idx} className="border border-border/60 bg-card">
                    <button
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full p-4 text-left flex justify-between items-center text-sm font-semibold hover:bg-muted/20 transition-colors"
                    >
                      <span>{faq.q}</span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="p-4 pt-0 text-xs text-muted-foreground leading-relaxed border-t border-border/20">
                        {faq.a}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* Final CTA Banner */}
        <section className="px-6 py-16 text-center max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold tracking-tight">Ready to Run Your Coaching Academy Autonomously?</h2>
          <p className="text-sm text-muted-foreground mt-2 max-w-xl mx-auto">
            Launch on the Free Starter tier today. No credit card required. Upgrade whenever you're ready to scale.
          </p>
          <div className="mt-8 flex justify-center gap-4">
            <Link
              href="/institution?action=create"
              className="rounded-lg px-6 py-3 text-xs font-semibold uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shadow-lg"
            >
              Create Institution Workspace
            </Link>
            <Link
              href="/courses"
              className="rounded-lg px-6 py-3 text-xs font-semibold uppercase tracking-wider border border-border hover:bg-accent transition-colors"
            >
              Explore Public Marketplace
            </Link>
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  )
}
