"use client"

import * as React from "react"
import Link from "next/link"
import {
  HelpCircle,
  LifeBuoy,
  MessageSquare,
  Mail,
  FileQuestion,
  ExternalLink,
  Send,
  CheckCircle2,
  Clock,
  ShieldAlert,
  BookOpen,
  Headphones,
  Search,
  Sparkles,
} from "lucide-react"
import { AppSidebar } from "@/components/app-sidebar"
import { NavUser } from "@/components/nav-user"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"

export default function SupportPage() {
  const [ticketSubject, setTicketSubject] = React.useState("")
  const [ticketCategory, setTicketCategory] = React.useState("technical")
  const [ticketPriority, setTicketPriority] = React.useState("medium")
  const [ticketMessage, setTicketMessage] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [submittedTicketId, setSubmittedTicketId] = React.useState<string | null>(null)
  const [faqSearch, setFaqSearch] = React.useState("")

  const faqs = [
    {
      q: "How do I access course certificates upon completion?",
      a: "Once you have completed 100% of the course lectures and passed the final module assessments, navigate to My Learning or the Course Overview to download your cryptographically signed PDF certificate.",
    },
    {
      q: "Can creators deploy courses on their own custom white-label domain?",
      a: "Yes. Enterprise and Pro institutions can configure custom CNAME records in Institution Settings -> Custom Domain to host academies under their own URLs.",
    },
    {
      q: "What payment gateways are supported for student purchases?",
      a: "LearnioX supports Razorpay (UPI, NetBanking, Cards) and Stripe (Global Cards, Apple Pay, Google Pay) with zero transaction locks and real-time webhook settlement.",
    },
    {
      q: "How do the AI Tutoring and Doubt Resolution tools work?",
      a: "The LearnioX AI Copilot is embedded directly within the classroom player. You can ask timestamp-anchored questions, generate revision quizzes, or debug code directly from the lecture notes.",
    },
    {
      q: "What should I do if a live WebRTC classroom stream disconnects?",
      a: "Our virtual classroom engine utilizes an automatic 3-tier reconnection fallback. If network drops occur, refreshing the classroom room or switching to audio-only mode restores your active state immediately.",
    },
  ]

  const filteredFaqs = faqs.filter(
    (item) =>
      item.q.toLowerCase().includes(faqSearch.toLowerCase()) ||
      item.a.toLowerCase().includes(faqSearch.toLowerCase())
  )

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault()
    if (!ticketSubject.trim() || !ticketMessage.trim()) {
      toast.error("Please fill in both the subject and description")
      return
    }

    setIsSubmitting(true)
    setTimeout(() => {
      const generatedId = `LX-${Math.floor(100000 + Math.random() * 900000)}`
      setSubmittedTicketId(generatedId)
      setIsSubmitting(false)
      setTicketSubject("")
      setTicketMessage("")
      toast.success(`Support ticket ${generatedId} created successfully! Our team will respond shortly.`)
    }, 700)
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        {/* Header */}
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-border/40 bg-background/95 backdrop-blur px-6">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink href="/dashboard" className="text-xs uppercase tracking-wider font-mono">
                  Dashboard
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage className="text-xs uppercase tracking-wider font-mono font-bold text-primary">
                  Support & Help Center
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="hidden sm:inline-flex text-[10px] font-mono border-emerald-500/30 text-emerald-500 gap-1.5">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Systems Operational (99.98%)
            </Badge>
            <NavUser />
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-6 md:p-10 max-w-6xl mx-auto w-full space-y-10">
          {/* Hero Banner */}
          <div className="rounded-xl border border-border/60 bg-gradient-to-br from-card via-card/80 to-primary/5 p-6 md:p-8 relative overflow-hidden">
            <div className="max-w-2xl space-y-3 relative z-10">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full border border-primary/20 bg-primary/10 text-primary text-xs font-medium">
                <LifeBuoy className="size-3.5" />
                LearnioX Global Support Center
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight font-sans">
                How can we help you today?
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Find answers in our knowledge base, submit an urgent technical ticket, or reach out to our dedicated engineering and customer success teams.
              </p>
            </div>
          </div>

          {/* Quick Help Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="rounded-lg border border-border/60 bg-card p-5 hover:border-primary/40 transition-colors space-y-2">
              <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <Headphones className="size-5" />
              </div>
              <h2 className="font-semibold text-sm">24/7 Priority Support</h2>
              <p className="text-xs text-muted-foreground">
                Direct email response within 2 hours for Pro and Institution Academy creators.
              </p>
              <a
                href="mailto:support@learniox.com"
                className="inline-flex items-center gap-1.5 text-xs text-primary font-medium hover:underline pt-1"
              >
                support@learniox.com <ExternalLink className="size-3" />
              </a>
            </div>

            <div className="rounded-lg border border-border/60 bg-card p-5 hover:border-primary/40 transition-colors space-y-2">
              <div className="size-9 rounded-lg bg-sky-500/10 text-sky-500 flex items-center justify-center">
                <MessageSquare className="size-5" />
              </div>
              <h2 className="font-semibold text-sm">Learner Community</h2>
              <p className="text-xs text-muted-foreground">
                Join our real-time community channels to ask questions and share feedback with peers.
              </p>
              <Link
                href="/community"
                className="inline-flex items-center gap-1.5 text-xs text-primary font-medium hover:underline pt-1"
              >
                Open Community Hub <ExternalLink className="size-3" />
              </Link>
            </div>

            <div className="rounded-lg border border-border/60 bg-card p-5 hover:border-primary/40 transition-colors space-y-2">
              <div className="size-9 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                <BookOpen className="size-5" />
              </div>
              <h2 className="font-semibold text-sm">Course Directory</h2>
              <p className="text-xs text-muted-foreground">
                Browse our complete catalog of certified technical courses, tracks, and live cohorts.
              </p>
              <Link
                href="/courses"
                className="inline-flex items-center gap-1.5 text-xs text-primary font-medium hover:underline pt-1"
              >
                Explore Courses <ExternalLink className="size-3" />
              </Link>
            </div>
          </div>

          {/* Support Ticket Section & FAQs */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Ticket Form */}
            <div className="lg:col-span-7 rounded-xl border border-border/60 bg-card p-6 md:p-8 space-y-6">
              <div className="space-y-1">
                <h2 className="text-lg font-bold">Open a Support Ticket</h2>
                <p className="text-xs text-muted-foreground">
                  Need dedicated assistance? Submit details below and an engineer will investigate your inquiry.
                </p>
              </div>

              {submittedTicketId ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-500 font-semibold text-sm">
                    <CheckCircle2 className="size-5" />
                    Ticket {submittedTicketId} Opened
                  </div>
                  <p className="text-xs text-muted-foreground">
                    A confirmation dispatch has been logged. Our tier-2 reliability team will notify your account email when updates are posted.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSubmittedTicketId(null)}
                    className="text-xs"
                  >
                    Submit Another Ticket
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmitTicket} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Subject</label>
                    <Input
                      placeholder="Brief summary of the issue (e.g. Video playback buffering in Lesson 4)"
                      value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)}
                      required
                      className="text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">Category</label>
                      <Select value={ticketCategory} onValueChange={setTicketCategory}>
                        <SelectTrigger className="text-xs">
                          <SelectValue placeholder="Category" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="technical">Technical / Platform Bug</SelectItem>
                          <SelectItem value="billing">Billing & Invoices</SelectItem>
                          <SelectItem value="course">Course & Content Access</SelectItem>
                          <SelectItem value="institution">Institution Studio Ops</SelectItem>
                          <SelectItem value="security">Account & Security</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">Priority</label>
                      <Select value={ticketPriority} onValueChange={setTicketPriority}>
                        <SelectTrigger className="text-xs">
                          <SelectValue placeholder="Priority" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">Low (General Query)</SelectItem>
                          <SelectItem value="medium">Medium (Standard)</SelectItem>
                          <SelectItem value="high">High (Workflow Blocked)</SelectItem>
                          <SelectItem value="urgent">Urgent (Production Down)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Detailed Description</label>
                    <textarea
                      rows={5}
                      placeholder="Describe what occurred, steps to reproduce, device/browser details, and relevant error messages..."
                      value={ticketMessage}
                      onChange={(e) => setTicketMessage(e.target.value)}
                      required
                      className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                  </div>

                  <Button type="submit" disabled={isSubmitting} className="w-full gap-2">
                    {isSubmitting ? (
                      <>
                        <Clock className="size-4 animate-spin" />
                        Submitting Ticket...
                      </>
                    ) : (
                      <>
                        <Send className="size-4" />
                        Submit Support Ticket
                      </>
                    )}
                  </Button>
                </form>
              )}
            </div>

            {/* Knowledge Base FAQs */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-border/60 bg-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">Frequently Asked Questions</h3>
                  <FileQuestion className="size-4 text-muted-foreground" />
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-2.5 size-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search FAQs..."
                    value={faqSearch}
                    onChange={(e) => setFaqSearch(e.target.value)}
                    className="pl-9 text-xs"
                  />
                </div>

                <div className="space-y-3 pt-2">
                  {filteredFaqs.map((faq, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-border/40 p-3.5 bg-muted/20 space-y-1.5"
                    >
                      <h4 className="text-xs font-bold text-foreground">{faq.q}</h4>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">{faq.a}</p>
                    </div>
                  ))}
                  {filteredFaqs.length === 0 && (
                    <div className="text-center py-6 text-xs text-muted-foreground">
                      No matching questions found. Submit a ticket above for assistance.
                    </div>
                  )}
                </div>
              </div>

              {/* Institution Support Notice */}
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 flex items-start gap-3">
                <Sparkles className="size-4 text-primary shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-medium text-foreground">Creator & Academy Admins</p>
                  <p className="text-muted-foreground leading-normal">
                    Academy administrators can also manage tenant-specific members, invites, and revenue policies in the{" "}
                    <Link href="/institution" className="text-primary hover:underline font-semibold">
                      Institution Studio
                    </Link>
                    .
                  </p>
                </div>
              </div>
            </div>
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
