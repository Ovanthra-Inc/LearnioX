"use client"

import React, { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  GraduationCap,
  Sparkles,
  Layers,
  Rocket,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  X,
  Compass,
  Cpu,
  Shield,
  Building2,
  Atom,
  BookOpen,
  DollarSign,
  Users,
  Clock,
  ChevronRight,
  Flame,
} from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { useAuth } from "@/hooks/useAuth"

export type OnboardingRole = "LEARNER" | "CREATOR" | "INSTITUTION"

interface OnboardingWizardProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onComplete?: (data: OnboardingData) => void
}

export interface OnboardingData {
  role: OnboardingRole
  interests: string[]
  weeklyCommitment?: string
  academyName?: string
  subjectDomain?: string
  monetizationModel?: string
}

const LEARNER_TRACKS = [
  {
    id: "fullstack",
    title: "Full-Stack & Microservices",
    desc: "Next.js 14, Python FastAPI, PostgreSQL 16, Redis & Docker",
    icon: Layers,
    color: "text-blue-400 bg-blue-500/10 border-blue-500/20",
  },
  {
    id: "genai",
    title: "Generative AI & Agentic Systems",
    desc: "LLMs, LangChain, RAG pipelines, pgvector & Whisper STT",
    icon: Sparkles,
    color: "text-purple-400 bg-purple-500/10 border-purple-500/20",
  },
  {
    id: "cloud",
    title: "Cloud Infrastructure & DevOps",
    desc: "Kubernetes, CI/CD, Terraform, Nginx Ingress & Telemetry",
    icon: Cpu,
    color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  },
  {
    id: "security",
    title: "Cyber Security & Cryptography",
    desc: "Zero Trust, OAuth 2.1, HMAC Join Tickets & Penetration Testing",
    icon: Shield,
    color: "text-rose-400 bg-rose-500/10 border-rose-500/20",
  },
  {
    id: "quantum",
    title: "Quantum Computing & Circuits",
    desc: "Qiskit, Bloch sphere, Superconducting qubits & Grover search",
    icon: Atom,
    color: "text-cyan-400 bg-cyan-500/10 border-cyan-500/20",
  },
]

const COMMITMENTS = [
  { id: "casual", label: "Casual Explorer", hours: "2 hrs/week", desc: "Self-paced study & weekend readings" },
  { id: "regular", label: "Core Upskilling", hours: "5 hrs/week", desc: "Hands-on projects & weekly quizzes" },
  { id: "intense", label: "Bootcamp Velocity", hours: "10+ hrs/week", desc: "Full immersion, hackathons & code reviews" },
]

export function OnboardingWizard({ open, onOpenChange, onComplete }: OnboardingWizardProps) {
  const router = useRouter()
  const { user } = useAuth()

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [selectedRole, setSelectedRole] = useState<OnboardingRole>("LEARNER")
  const [selectedTracks, setSelectedTracks] = useState<string[]>(["fullstack", "genai"])
  const [selectedCommitment, setSelectedCommitment] = useState("regular")
  const [academyName, setAcademyName] = useState(user?.name ? `${user.name}'s Academy` : "Apex Engineering Lab")
  const [subjectDomain, setSubjectDomain] = useState("Software Engineering & AI")
  const [monetizationModel, setMonetizationModel] = useState("HYBRID")

  const toggleTrack = (id: string) => {
    setSelectedTracks((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((t) => t !== id) : prev) : [...prev, id]
    )
  }

  const handleFinish = (destination?: string) => {
    const data: OnboardingData = {
      role: selectedRole,
      interests: selectedTracks,
      weeklyCommitment: selectedCommitment,
      academyName: selectedRole !== "LEARNER" ? academyName : undefined,
      subjectDomain: selectedRole !== "LEARNER" ? subjectDomain : undefined,
      monetizationModel: selectedRole !== "LEARNER" ? monetizationModel : undefined,
    }

    if (typeof window !== "undefined") {
      localStorage.setItem("learniox_onboarded", "true")
      localStorage.setItem("learniox_onboarding_data", JSON.stringify(data))
    }

    toast.success("Welcome aboard! Your personalized workspace is ready. 🚀")
    onComplete?.(data)
    onOpenChange(false)

    if (destination) {
      router.push(destination)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl border-border/80 bg-neutral-950 p-6 sm:p-8 shadow-2xl text-foreground">
        {/* Step Progress Bar */}
        <div className="flex items-center justify-between pb-4 border-b border-border/60">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-xs font-mono font-bold text-primary">
              {step}/3
            </span>
            <div>
              <DialogTitle className="text-sm font-semibold tracking-wide text-foreground">
                {step === 1 && "Choose Your Learning & Creation Path"}
                {step === 2 && (selectedRole === "LEARNER" ? "Select Your Focus Tracks" : "Configure Your Academy Setup")}
                {step === 3 && "Your Launchpad is Ready"}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {step === 1 && "Tailor your experience to your immediate goals in LearnioX"}
                {step === 2 && (selectedRole === "LEARNER" ? "Pick the stacks and commitment pace that match your career goals" : "Define your academy domain and primary revenue architecture")}
                {step === 3 && "Explore verified curriculums, live labs, or trigger the autonomous AI setup agent"}
              </DialogDescription>
            </div>
          </div>
          <Badge variant="outline" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground border-border/60">
            {selectedRole}
          </Badge>
        </div>

        {/* STEP 1: IDENTITY & ROLE SELECTION */}
        {step === 1 && (
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Learner Card */}
              <button
                type="button"
                onClick={() => setSelectedRole("LEARNER")}
                className={cn(
                  "flex flex-col text-left p-4 rounded-xl border transition-all duration-200 cursor-pointer relative",
                  selectedRole === "LEARNER"
                    ? "border-primary bg-primary/10 ring-1 ring-primary/40 shadow-lg shadow-primary/10"
                    : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                )}
              >
                {selectedRole === "LEARNER" && (
                  <CheckCircle2 className="size-4 text-primary absolute top-3 right-3" />
                )}
                <div className="size-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-3">
                  <GraduationCap className="size-5" />
                </div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Learner</h4>
                <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                  Master production engineering stacks, write notes, solve doubts with 24/7 AI, and earn verified cryptographic certificates.
                </p>
                <div className="mt-3 flex items-center gap-1.5 text-[10px] font-mono text-blue-400">
                  <BookOpen className="size-3" /> Catalog & Classroom
                </div>
              </button>

              {/* Creator Card */}
              <button
                type="button"
                onClick={() => setSelectedRole("CREATOR")}
                className={cn(
                  "flex flex-col text-left p-4 rounded-xl border transition-all duration-200 cursor-pointer relative",
                  selectedRole === "CREATOR"
                    ? "border-primary bg-primary/10 ring-1 ring-primary/40 shadow-lg shadow-primary/10"
                    : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                )}
              >
                {selectedRole === "CREATOR" && (
                  <CheckCircle2 className="size-4 text-primary absolute top-3 right-3" />
                )}
                <div className="size-10 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-3">
                  <Flame className="size-5" />
                </div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Creator</h4>
                <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                  Publish courses, host Discord-style community channels, generate AI assessments, and sell subscriptions or coupons.
                </p>
                <div className="mt-3 flex items-center gap-1.5 text-[10px] font-mono text-purple-400">
                  <DollarSign className="size-3" /> Studio & Memberships
                </div>
              </button>

              {/* Institution Card */}
              <button
                type="button"
                onClick={() => setSelectedRole("INSTITUTION")}
                className={cn(
                  "flex flex-col text-left p-4 rounded-xl border transition-all duration-200 cursor-pointer relative",
                  selectedRole === "INSTITUTION"
                    ? "border-primary bg-primary/10 ring-1 ring-primary/40 shadow-lg shadow-primary/10"
                    : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                )}
              >
                {selectedRole === "INSTITUTION" && (
                  <CheckCircle2 className="size-4 text-primary absolute top-3 right-3" />
                )}
                <div className="size-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-3">
                  <Building2 className="size-5" />
                </div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Academy</h4>
                <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                  Enterprise organization workspace with custom branding, faculty RBAC roles, live WebRTC control rooms, and telemetry.
                </p>
                <div className="mt-3 flex items-center gap-1.5 text-[10px] font-mono text-emerald-400">
                  <Users className="size-3" /> Team RBAC & Scalability
                </div>
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: CUSTOMIZATION (LEARNER TRACKS vs CREATOR ACADEMY SETUP) */}
        {step === 2 && selectedRole === "LEARNER" && (
          <div className="space-y-4 py-3">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">
                Select Your Focus Tracks (Choose at least 1)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {LEARNER_TRACKS.map((t) => {
                  const Icon = t.icon
                  const active = selectedTracks.includes(t.id)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTrack(t.id)}
                      className={cn(
                        "flex items-start gap-3 p-3 rounded-lg border text-left transition-all duration-150 cursor-pointer",
                        active
                          ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                          : "border-border/60 bg-muted/15 hover:border-border hover:bg-muted/30"
                      )}
                    >
                      <div className={cn("size-8 rounded-md border flex items-center justify-center shrink-0 mt-0.5", t.color)}>
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-foreground truncate">{t.title}</p>
                          {active && <CheckCircle2 className="size-3.5 text-primary shrink-0 ml-1" />}
                        </div>
                        <p className="text-[10px] text-muted-foreground line-clamp-2 mt-0.5">{t.desc}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="pt-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">
                Weekly Study Velocity
              </label>
              <div className="grid grid-cols-3 gap-2">
                {COMMITMENTS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCommitment(c.id)}
                    className={cn(
                      "p-3 rounded-lg border text-left transition-all duration-150 cursor-pointer",
                      selectedCommitment === c.id
                        ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                        : "border-border/60 bg-muted/15 hover:border-border hover:bg-muted/30"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">{c.hours}</span>
                      {selectedCommitment === c.id && <CheckCircle2 className="size-3 text-primary" />}
                    </div>
                    <p className="text-[10px] font-medium text-primary mt-0.5">{c.label}</p>
                    <p className="text-[9px] text-muted-foreground mt-1 line-clamp-1">{c.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 2 && selectedRole !== "LEARNER" && (
          <div className="space-y-4 py-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Academy / Channel Workspace Name</label>
              <input
                type="text"
                value={academyName}
                onChange={(e) => setAcademyName(e.target.value)}
                placeholder="e.g. Ovanthra Institute of AI"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Curriculum Domain & Focus</label>
              <input
                type="text"
                value={subjectDomain}
                onChange={(e) => setSubjectDomain(e.target.value)}
                placeholder="e.g. Distributed Cloud & Autonomous Systems"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Monetization Architecture</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "COURSES", label: "One-Time Purchases", desc: "Razorpay / Stripe checkout per course" },
                  { id: "MEMBERSHIP", label: "Patreon Memberships", desc: "Monthly & yearly recurring passes" },
                  { id: "HYBRID", label: "Hybrid Revenue", desc: "Both courses and all-access passes" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMonetizationModel(m.id)}
                    className={cn(
                      "p-3 rounded-lg border text-left transition-all duration-150 cursor-pointer",
                      monetizationModel === m.id
                        ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                        : "border-border/60 bg-muted/15 hover:border-border hover:bg-muted/30"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-foreground">{m.label}</span>
                      {monetizationModel === m.id && <CheckCircle2 className="size-3 text-primary" />}
                    </div>
                    <p className="text-[9px] text-muted-foreground mt-1 line-clamp-2">{m.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: LAUNCHPAD SUMMARY & INSTANT ACTIONS */}
        {step === 3 && (
          <div className="space-y-4 py-3">
            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Rocket className="size-3.5" /> Workspace Profile Configured
                </span>
                <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary bg-primary/5">
                  Ready to Launch
                </Badge>
              </div>
              <p className="text-xs text-foreground">
                {selectedRole === "LEARNER"
                  ? `Configured for ${selectedTracks.length} active learning tracks at a ${selectedCommitment} velocity.`
                  : `Academy "${academyName}" configured for ${subjectDomain} with ${monetizationModel} revenue model.`}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Suggested Immediate Actions:
              </p>

              {selectedRole === "LEARNER" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleFinish("/courses")}
                    className="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-muted/20 hover:border-primary hover:bg-primary/5 transition-all duration-150 text-left group cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                        Browse Course Catalog
                      </p>
                      <p className="text-[10px] text-muted-foreground">Explore filtered courses by stack</p>
                    </div>
                    <ArrowRight className="size-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleFinish("/dashboard/my-learning")}
                    className="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-muted/20 hover:border-primary hover:bg-primary/5 transition-all duration-150 text-left group cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                        My Learning Command Center
                      </p>
                      <p className="text-[10px] text-muted-foreground">Check enrolled courses & certificates</p>
                    </div>
                    <ArrowRight className="size-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleFinish("/institution")}
                    className="flex items-center justify-between p-3 rounded-lg border border-purple-500/30 bg-purple-500/5 hover:border-purple-500 hover:bg-purple-500/10 transition-all duration-150 text-left group cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-semibold text-purple-300 group-hover:text-purple-200 transition-colors flex items-center gap-1.5">
                        <Sparkles className="size-3.5" /> Turnkey AI Setup Agent
                      </p>
                      <p className="text-[10px] text-muted-foreground">Auto-generate courses, chat & live room in seconds</p>
                    </div>
                    <ArrowRight className="size-4 text-purple-400 group-hover:translate-x-0.5 transition-all" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleFinish("/institution")}
                    className="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-muted/20 hover:border-primary hover:bg-primary/5 transition-all duration-150 text-left group cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                        Creator Studio Workspace
                      </p>
                      <p className="text-[10px] text-muted-foreground">Manage coupons, memberships & uploads</p>
                    </div>
                    <ArrowRight className="size-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal Action Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-border/60">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStep((s) => (s - 1) as any)}
              className="text-xs gap-1"
            >
              <ArrowLeft className="size-3.5" /> Back
            </Button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Skip for now
            </button>
          )}

          {step < 3 ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setStep((s) => (s + 1) as any)}
              className="text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
            >
              Next Step <ArrowRight className="size-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => handleFinish()}
              className="text-xs gap-1.5 bg-primary text-primary-foreground font-semibold shadow-lg shadow-primary/20"
            >
              Complete Setup <CheckCircle2 className="size-3.5" />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
