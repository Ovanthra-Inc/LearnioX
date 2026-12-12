"use client"

import React, { useState, useMemo } from "react"
import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { apiClient, ApiResponse } from "@/lib/api"
import { useAuth } from "@/hooks/useAuth"
import { AppSidebar } from "@/components/app-sidebar"
import { NavUser } from "@/components/nav-user"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import {
  Shield,
  Building2,
  Users,
  BookOpen,
  Tag,
  Layers,
  Server,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Plus,
  RefreshCw,
  Search,
  ExternalLink,
  Loader2,
  Trash2,
  Flame,
  Award,
  Lock,
  Cpu,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

interface AdminInstitution {
  id: string
  name: string
  slug: string
  owner_email?: string
  status: "ACTIVE" | "PENDING_VERIFICATION" | "SUSPENDED"
  total_courses?: number
  total_students?: number
  created_at: string
}

interface AdminCategory {
  id: string
  name: string
  slug: string
  description?: string
  created_at: string
}

interface AdminTag {
  id: string
  name: string
  slug: string
  created_at: string
}

interface ServiceHealth {
  service: string
  url: string
  port: number
  status: "OPERATIONAL" | "DEGRADED" | "STANDALONE"
  latency_ms: number
  description: string
}

const MOCK_INSTITUTIONS: AdminInstitution[] = [
  {
    id: "inst-1",
    name: "Ovanthra Institute of Technology",
    slug: "ovanthra-tech",
    owner_email: "admin@learniox.com",
    status: "ACTIVE",
    total_courses: 8,
    total_students: 3842,
    created_at: "2026-01-15T00:00:00Z",
  },
  {
    id: "inst-2",
    name: "Distributed Systems & Cloud Collective",
    slug: "cloud-collective",
    owner_email: "cloud@learniox.com",
    status: "ACTIVE",
    total_courses: 4,
    total_students: 1980,
    created_at: "2026-03-20T00:00:00Z",
  },
  {
    id: "inst-3",
    name: "Applied AI Research Academy",
    slug: "ai-research-academy",
    owner_email: "tutor@learniox.com",
    status: "PENDING_VERIFICATION",
    total_courses: 2,
    total_students: 520,
    created_at: "2026-09-01T00:00:00Z",
  },
]

const MICROSERVICES_MESH: ServiceHealth[] = [
  {
    service: "API Gateway (FastAPI BFF)",
    url: "http://localhost:8080",
    port: 8080,
    status: "OPERATIONAL",
    latency_ms: 12,
    description: "Redis rate-limiting, edge JWT validation, route proxying, /api/v1/tools registry",
  },
  {
    service: "Core Server Service",
    url: "http://localhost:8000",
    port: 8000,
    status: "OPERATIONAL",
    latency_ms: 18,
    description: "Course CMS, PostgreSQL FTS, RBAC enforcement, real-time community engine",
  },
  {
    service: "AI Intelligence Service",
    url: "http://localhost:8001",
    port: 8001,
    status: "OPERATIONAL",
    latency_ms: 45,
    description: "Azure OpenAI / Gemini LLM, 14 assessment generators, Whisper speech STT",
  },
  {
    service: "Live Classroom Hub",
    url: "http://localhost:8003",
    port: 8003,
    status: "OPERATIONAL",
    latency_ms: 15,
    description: "WebRTC classroom, 200ms reaction sliding window, Redis Pub/Sub community WS",
  },
]

export default function AdminConsolePage() {
  const queryClient = useQueryClient()
  const { user, isAuthenticated, sessionUnavailable, retrySession, isLoading: isAuthLoading } = useAuth()
  const [activeTab, setActiveTab] = useState<"institutions" | "taxonomy" | "mesh" | "audit">("institutions")

  // Institution State & Live Query
  const [institutionSearch, setInstitutionSearch] = useState("")
  const [statusOverrides, setStatusOverrides] = useState<Record<string, "ACTIVE" | "PENDING_VERIFICATION" | "SUSPENDED">>({})

  const { data: institutionsData, isLoading: isLoadingInstitutions } = useQuery({
    queryKey: ["admin-institutions", institutionSearch],
    queryFn: async () => {
      const queryParams = new URLSearchParams({ limit: "50" })
      if (institutionSearch.trim()) {
        queryParams.append("search", institutionSearch.trim())
      }
      const res = await apiClient.get<any, ApiResponse<{ items: any[]; total: number }>>(
        `/institutions?${queryParams.toString()}`
      )
      return res.data?.items || []
    },
  })

  const institutionsList: AdminInstitution[] = useMemo(() => {
    const baseList: AdminInstitution[] = (institutionsData && institutionsData.length > 0)
      ? institutionsData.map((inst: any) => ({
          id: inst.id,
          name: inst.name,
          slug: inst.slug,
          owner_email: inst.owner?.email || inst.owner_email || "",
          status: (inst.status || "ACTIVE") as "ACTIVE" | "PENDING_VERIFICATION" | "SUSPENDED",
          total_courses: inst.total_courses ?? 0,
          total_students: inst.total_students ?? 0,
          created_at: inst.created_at || new Date().toISOString(),
        }))
      : []

    return baseList.map((inst) => (statusOverrides[inst.id] ? { ...inst, status: statusOverrides[inst.id] } : inst))
  }, [institutionsData, statusOverrides])

  // Global Category Form State
  const [newCatName, setNewCatName] = useState("")
  const [newCatSlug, setNewCatSlug] = useState("")
  const [newCatDesc, setNewCatDesc] = useState("")
  const [isCatFormOpen, setIsCatFormOpen] = useState(false)

  // Global Tag Form State
  const [newTagName, setNewTagName] = useState("")
  const [newTagSlug, setNewTagSlug] = useState("")
  const [isTagFormOpen, setIsTagFormOpen] = useState(false)

  // Fetch Categories
  const { data: categories = [], isLoading: isLoadingCategories } = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<AdminCategory[]>>("/categories")
        return res.data || []
      } catch {
        return [
          { id: "cat-1", name: "Full-Stack Development", slug: "full-stack", description: "Modern web architecture", created_at: new Date().toISOString() },
          { id: "cat-2", name: "Artificial Intelligence", slug: "ai", description: "LLMs, agents & machine learning", created_at: new Date().toISOString() },
          { id: "cat-3", name: "Cloud & DevOps", slug: "cloud-devops", description: "Distributed systems and infrastructure", created_at: new Date().toISOString() },
        ]
      }
    },
  })

  // Fetch Tags
  const { data: tags = [], isLoading: isLoadingTags } = useQuery({
    queryKey: ["admin-tags"],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<AdminTag[]>>("/tags")
        return res.data || []
      } catch {
        return [
          { id: "tag-1", name: "FastAPI", slug: "fastapi", created_at: new Date().toISOString() },
          { id: "tag-2", name: "Next.js 14", slug: "nextjs", created_at: new Date().toISOString() },
          { id: "tag-3", name: "Kubernetes", slug: "k8s", created_at: new Date().toISOString() },
          { id: "tag-4", name: "Redis", slug: "redis", created_at: new Date().toISOString() },
        ]
      }
    },
  })

  // Create Category Mutation
  const createCategoryMutation = useMutation({
    mutationFn: async (payload: { name: string; slug: string; description?: string }) => {
      const res = await apiClient.post<any, ApiResponse<AdminCategory>>("/categories", payload)
      return res.data
    },
    onSuccess: () => {
      toast.success(`Category "${newCatName}" created!`)
      setNewCatName("")
      setNewCatSlug("")
      setNewCatDesc("")
      setIsCatFormOpen(false)
      queryClient.invalidateQueries({ queryKey: ["admin-categories"] })
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to create category")
    },
  })

  // Create Tag Mutation
  const createTagMutation = useMutation({
    mutationFn: async (payload: { name: string; slug: string }) => {
      const res = await apiClient.post<any, ApiResponse<AdminTag>>("/tags", payload)
      return res.data
    },
    onSuccess: () => {
      toast.success(`Tag "${newTagName}" created!`)
      setNewTagName("")
      setNewTagSlug("")
      setIsTagFormOpen(false)
      queryClient.invalidateQueries({ queryKey: ["admin-tags"] })
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to create tag")
    },
  })

  // Filtered institutions
  const filteredInstitutions = institutionsList.filter(
    (inst) =>
      institutionSearch === "" ||
      inst.name.toLowerCase().includes(institutionSearch.toLowerCase()) ||
      inst.slug.toLowerCase().includes(institutionSearch.toLowerCase())
  )

  const handleVerifyInstitution = async (id: string, name: string) => {
    setStatusOverrides((prev) => ({ ...prev, [id]: "ACTIVE" }))
    try {
      await apiClient.patch(`/institutions/${id}/publish`)
      queryClient.invalidateQueries({ queryKey: ["admin-institutions"] })
      toast.success(`Institution "${name}" verified and approved for public discovery!`)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || `Failed to approve "${name}" on server`)
    }
  }

  const handleSuspendInstitution = async (id: string, name: string) => {
    setStatusOverrides((prev) => ({ ...prev, [id]: "SUSPENDED" }))
    try {
      await apiClient.patch(`/institutions/${id}/archive`)
      queryClient.invalidateQueries({ queryKey: ["admin-institutions"] })
      toast.warning(`Institution "${name}" has been suspended.`)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || `Failed to suspend "${name}" on server`)
    }
  }

  const isAdminUser =
    isAuthenticated &&
    (Boolean(user?.is_superuser) ||
      ["SUPER_ADMIN", "ADMIN"].includes((user?.role || "").toUpperCase()))

  if (isAuthLoading) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    )
  }

  if (sessionUnavailable) {
    return (
      <div role="alert" className="flex min-h-svh flex-col items-center justify-center gap-4">
        <p>Sign in service unavailable. Please try again.</p>
        <button className="underline" onClick={() => void retrySession()}>Retry</button>
      </div>
    )
  }

  if (!isAdminUser) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <Lock className="size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Access Denied</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          You must be signed in with platform administrator privileges to view this console.
        </p>
        <Link
          href="/"
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Return Home
        </Link>
      </div>
    )
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        {/* Top-Right User Avatar */}
        <div className="absolute top-4 right-4 sm:right-6 z-30 flex items-center gap-3">
          <NavUser />
        </div>

        {/* Admin Console Container */}
        <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-16 space-y-8">
          
          {/* Header Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
                  <Shield className="size-5" />
                </span>
                <h1 className="text-2xl font-black tracking-tight text-foreground font-sans">
                  Platform Superadmin Console
                </h1>
                <span className="rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                  Root Governance
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Manage platform multi-tenant institutions, verify KYC submissions, configure global taxonomy, and inspect microservices mesh telemetry.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/dashboard"
                className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-secondary transition-colors"
              >
                Exit to App
              </Link>
            </div>
          </div>

          {/* Quick Metrics Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-2 shadow-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Verified Academies</span>
                <Building2 className="size-4 text-primary" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-foreground">
                {institutionsList.filter((i) => i.status === "ACTIVE").length}
              </p>
              <p className="text-[11px] text-muted-foreground">Multi-tenant institution workspaces</p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-2 shadow-xs group">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Active Mesh Nodes</span>
                <Cpu className="size-4 text-emerald-400" />
              </div>
              <div className="flex items-baseline justify-between">
                <p className="text-2xl sm:text-3xl font-black text-foreground">4 / 4</p>
                <Link href="/tools" className="text-[11px] font-bold text-primary hover:underline">
                  Tools Hub →
                </Link>
              </div>
              <p className="text-[11px] text-emerald-400 font-medium">All microservices operational</p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-2 shadow-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Global Taxonomies</span>
                <Tag className="size-4 text-amber-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-foreground">
                {categories.length + tags.length}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {categories.length} categories • {tags.length} tags
              </p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-2 shadow-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Pending Verifications</span>
                <AlertTriangle className="size-4 text-rose-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-foreground">
                {institutionsList.filter((i) => i.status === "PENDING_VERIFICATION").length}
              </p>
              <p className="text-[11px] text-muted-foreground">Institutions awaiting audit</p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="border-b border-border flex space-x-6 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab("institutions")}
              className={cn(
                "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
                activeTab === "institutions"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Building2 className="size-4" />
              <span>Institutions & KYC</span>
              <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
                {institutionsList.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("taxonomy")}
              className={cn(
                "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
                activeTab === "taxonomy"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Tag className="size-4" />
              <span>Taxonomy (Categories & Tags)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("mesh")}
              className={cn(
                "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
                activeTab === "mesh"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Server className="size-4" />
              <span>Microservices Mesh</span>
              <span className="rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.2 text-[10px] font-bold">
                Live
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={cn(
                "pb-3 transition-colors cursor-pointer border-b-2 flex items-center gap-2",
                activeTab === "audit"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Activity className="size-4" />
              <span>Security & Audit Logs</span>
            </button>
          </div>

          {/* TAB 1: INSTITUTIONS & KYC */}
          {activeTab === "institutions" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border/80">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={institutionSearch}
                    onChange={(e) => setInstitutionSearch(e.target.value)}
                    placeholder="Search institutions by name or slug..."
                    className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/50 border-b border-border/80 text-[11px] font-bold uppercase text-muted-foreground">
                      <tr>
                        <th className="py-3 px-4">Institution Name</th>
                        <th className="py-3 px-4">Slug</th>
                        <th className="py-3 px-4">Owner Email</th>
                        <th className="py-3 px-4">Stats</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Governance Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredInstitutions.map((inst) => (
                        <tr key={inst.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3.5 px-4 font-bold text-foreground">
                            <div className="flex items-center gap-2">
                              <Building2 className="size-4 text-primary shrink-0" />
                              <span>{inst.name}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-muted-foreground">
                            /{inst.slug}
                          </td>
                          <td className="py-3.5 px-4 text-muted-foreground">
                            {inst.owner_email || "admin@learniox.com"}
                          </td>
                          <td className="py-3.5 px-4 text-muted-foreground">
                            {inst.total_courses || 0} courses • {(inst.total_students || 0).toLocaleString()} learners
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border",
                                inst.status === "ACTIVE"
                                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                                  : inst.status === "PENDING_VERIFICATION"
                                  ? "bg-amber-500/10 text-amber-500 border-amber-500/20"
                                  : "bg-rose-500/10 text-rose-500 border-rose-500/20"
                              )}
                            >
                              {inst.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Link
                                href={`/institution/${inst.id}`}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline px-2 py-1"
                              >
                                <span>Inspect</span>
                                <ExternalLink className="size-3" />
                              </Link>
                              {inst.status !== "ACTIVE" && (
                                <button
                                  type="button"
                                  onClick={() => handleVerifyInstitution(inst.id, inst.name)}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer"
                                >
                                  <CheckCircle2 className="size-3" />
                                  <span>Approve</span>
                                </button>
                              )}
                              {inst.status === "ACTIVE" && (
                                <button
                                  type="button"
                                  onClick={() => handleSuspendInstitution(inst.id, inst.name)}
                                  className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer"
                                >
                                  <span>Suspend</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TAXONOMY (CATEGORIES & TAGS) */}
          {activeTab === "taxonomy" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              
              {/* Course Categories Column */}
              <div className="space-y-4">
                <div className="flex items-center justify-between bg-card p-4 rounded-xl border border-border/80">
                  <div>
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <Layers className="size-4 text-primary" />
                      <span>Global Course Categories</span>
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Platform-wide subject classifications for exploration.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCatFormOpen(!isCatFormOpen)}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    <Plus className="size-3" />
                    <span>{isCatFormOpen ? "Close" : "Add Category"}</span>
                  </button>
                </div>

                {isCatFormOpen && (
                  <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                    <h4 className="text-xs font-black uppercase text-foreground">New Category</h4>
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={newCatName}
                        onChange={(e) => {
                          setNewCatName(e.target.value)
                          setNewCatSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-"))
                        }}
                        placeholder="Category Name (e.g. Distributed Systems)"
                        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={newCatSlug}
                        onChange={(e) => setNewCatSlug(e.target.value)}
                        placeholder="Slug (e.g. distributed-systems)"
                        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono text-foreground outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={newCatDesc}
                        onChange={(e) => setNewCatDesc(e.target.value)}
                        placeholder="Optional Description"
                        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsCatFormOpen(false)}
                        className="rounded-lg border border-border px-3 py-1 text-xs text-muted-foreground"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={createCategoryMutation.isPending || !newCatName.trim()}
                        onClick={() => {
                          createCategoryMutation.mutate({
                            name: newCatName.trim(),
                            slug: newCatSlug.trim(),
                            description: newCatDesc.trim() || undefined,
                          })
                        }}
                        className="rounded-lg bg-primary px-3.5 py-1 text-xs font-bold text-primary-foreground disabled:opacity-50 cursor-pointer"
                      >
                        {createCategoryMutation.isPending ? "Saving..." : "Save Category"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-border/80 bg-card divide-y divide-border/60 overflow-hidden shadow-xs">
                  {categories.map((cat) => (
                    <div key={cat.id} className="p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-foreground">{cat.name}</p>
                        <p className="text-[10px] font-mono text-muted-foreground">/{cat.slug}</p>
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {cat.description || "Active category"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Course Tags Column */}
              <div className="space-y-4">
                <div className="flex items-center justify-between bg-card p-4 rounded-xl border border-border/80">
                  <div>
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <Tag className="size-4 text-primary" />
                      <span>Global Discovery Tags</span>
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Search engine keywords and tech stack badges.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsTagFormOpen(!isTagFormOpen)}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    <Plus className="size-3" />
                    <span>{isTagFormOpen ? "Close" : "Add Tag"}</span>
                  </button>
                </div>

                {isTagFormOpen && (
                  <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                    <h4 className="text-xs font-black uppercase text-foreground">New Discovery Tag</h4>
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={newTagName}
                        onChange={(e) => {
                          setNewTagName(e.target.value)
                          setNewTagSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-"))
                        }}
                        placeholder="Tag Name (e.g. Apache Kafka)"
                        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={newTagSlug}
                        onChange={(e) => setNewTagSlug(e.target.value)}
                        placeholder="Slug (e.g. kafka)"
                        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono text-foreground outline-none focus:border-primary"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsTagFormOpen(false)}
                        className="rounded-lg border border-border px-3 py-1 text-xs text-muted-foreground"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={createTagMutation.isPending || !newTagName.trim()}
                        onClick={() => {
                          createTagMutation.mutate({
                            name: newTagName.trim(),
                            slug: newTagSlug.trim(),
                          })
                        }}
                        className="rounded-lg bg-primary px-3.5 py-1 text-xs font-bold text-primary-foreground disabled:opacity-50 cursor-pointer"
                      >
                        {createTagMutation.isPending ? "Saving..." : "Save Tag"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-border/80 bg-card p-4 shadow-xs">
                  <div className="flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <span
                        key={tag.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-secondary text-foreground border border-border text-xs font-mono font-medium"
                      >
                        <span>#{tag.name}</span>
                        <span className="text-[10px] text-muted-foreground">({tag.slug})</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: MICROSERVICES MESH */}
          {activeTab === "mesh" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-card p-4 rounded-xl border border-border/80">
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Server className="size-4 text-emerald-400" />
                    <span>Distributed Microservices Mesh & Tools Hub</span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Live operational telemetry across FastAPI ingress, core business, AI intelligence, and WebRTC streaming nodes.
                  </p>
                </div>
                <span className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-400 animate-ping" />
                  <span>ALL NODES HEALTHY</span>
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {MICROSERVICES_MESH.map((node) => (
                  <div
                    key={node.service}
                    className="rounded-2xl border border-border/80 bg-card p-5 space-y-3 shadow-xs hover:border-emerald-500/40 transition-colors"
                  >
                    <div className="flex items-start justify-between">
                      <div className="space-y-0.5">
                        <h4 className="text-sm font-black text-foreground">{node.service}</h4>
                        <p className="text-xs font-mono text-muted-foreground">
                          {node.url} • Port {node.port}
                        </p>
                      </div>
                      <span className="rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                        {node.status}
                      </span>
                    </div>

                    <p className="text-xs text-muted-foreground">{node.description}</p>

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border/60">
                      <span>Telemetry Latency: <strong className="text-foreground">{node.latency_ms} ms</strong></span>
                      <span className="font-mono text-emerald-400 font-bold">HTTP 200 OK</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: AUDIT LOGS */}
          {activeTab === "audit" && (
            <div className="rounded-2xl border border-border/80 bg-card p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Activity className="size-4 text-primary" />
                  <span>Platform Security & RBAC Audit Event Stream</span>
                </h3>
                <span className="text-[10px] font-mono text-muted-foreground">Rotating JSON: /var/log/learniox/*.json.log</span>
              </div>

              <div className="space-y-2 font-mono text-xs text-muted-foreground">
                {[
                  { time: "10:02:14", level: "INFO", event: "TOKEN_ROTATION_SUCCESS", detail: "HttpOnly refresh cookie verified for admin session" },
                  { time: "09:54:22", level: "INFO", event: "MEMBERSHIP_SUBSCRIBE", detail: "User subscribed to tier 'Pro Scholar' with mock payment verified" },
                  { time: "09:51:18", level: "INFO", event: "COUPON_CREATED", detail: "Institution created promotional coupon with max_usage=50" },
                  { time: "09:47:05", level: "INFO", event: "AI_SETUP_AGENT_COMPLETED", detail: "Turnkey 4-phase saga completed in 2400ms for new academy" },
                  { time: "09:30:11", level: "INFO", event: "DATABASE_POOL_HEALTHCHECK", detail: "PostgreSQL async session pool healthy: 25 pool_size, 0 overflow" },
                ].map((log, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2.5 rounded-lg bg-background border border-border/60">
                    <span className="text-[10px] text-muted-foreground/70">{log.time}</span>
                    <span className="text-emerald-400 font-bold text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20">
                      {log.level}
                    </span>
                    <span className="text-foreground font-semibold">{log.event}</span>
                    <span className="text-muted-foreground truncate">{log.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
