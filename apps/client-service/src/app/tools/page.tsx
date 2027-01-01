"use client"

import React, { useState, useMemo, useEffect } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { apiClient, ApiResponse } from "@/lib/api"
import { AppSidebar } from "@/components/app-sidebar"
import { AppTopBar } from "@/components/layout/app-top-bar"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Boxes,
  Cpu,
  Radio,
  Database,
  Sparkles,
  Key,
  Copy,
  Check,
  ExternalLink,
  Play,
  Send,
  Code2,
  Terminal,
  Search,
  Filter,
  CheckCircle2,
  Layers,
  ShieldCheck,
  BookOpen,
  Loader2,
  ArrowRight,
  Workflow,
  Server,
  Zap,
  RefreshCw,
  ChevronRight,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

interface ToolItem {
  id: string
  name: string
  category: string
  version: string
  route_prefix: string
  capabilities: string[]
  standalone_usable: boolean
  auth_methods: string[]
  description?: string
}

interface ToolsHubData {
  total_tools: number
  tools: ToolItem[]
}

const FALLBACK_TOOLS: ToolItem[] = [
  {
    id: "learniox-ai-intelligence",
    name: "AI Intelligence & Assessment Engine",
    category: "AI_ASSESSMENT_AND_RAG",
    version: "1.0.0",
    route_prefix: "/api/v1/ai",
    capabilities: [
      "assessments.generate_14_types",
      "assessments.automated_rubric_grading",
      "transcription.whisper_stt",
      "curriculum.syllabus_ai_generator",
      "tutor.rag_doubt_resolver",
      "setup_agent.autonomous_academy_provisioning",
    ],
    standalone_usable: true,
    auth_methods: ["Bearer JWT", "X-API-Key"],
    description:
      "Autonomous AI microservice powered by Google Gemini 2.0 and Whisper STT for automated 14-type assessment generation, rubric evaluation, and turnkey institution provisioning.",
  },
  {
    id: "learniox-live-classroom",
    name: "Live Classroom & WebSockets Hub",
    category: "REAL_TIME_MEDIA",
    version: "1.0.0",
    route_prefix: "/api/v1/live",
    capabilities: [
      "classroom.webrtc_signaling",
      "classroom.livekit_sfu_grants",
      "classroom.reaction_storm_batching",
      "whiteboard.vector_sync",
      "attendance.automated_reconciliation",
      "community.realtime_websocket_fanout",
    ],
    standalone_usable: true,
    auth_methods: ["Bearer JWT", "X-API-Key", "Join Ticket"],
    description:
      "High-concurrency virtual classroom WebSocket signaling server with 200ms reaction sliding window, whiteboard vector synchronization, and attendance reconciliation.",
  },
  {
    id: "learniox-core-os",
    name: "Core Ed-Tech OS & Community Hub",
    category: "LMS_CORE_COMMUNITY_PAYMENTS",
    version: "1.0.0",
    route_prefix: "/api/v1",
    capabilities: [
      "courses.full_lifecycle_authoring",
      "community.discord_telegram_channels",
      "rbac.custom_institution_roles",
      "search.fts_trigram_engine",
      "payments.atomic_redis_locks",
      "certificates.automated_generation",
    ],
    standalone_usable: true,
    auth_methods: ["Bearer JWT", "X-API-Key"],
    description:
      "Central multi-tenant LMS backbone providing course authoring, hierarchical RBAC permissions, PostgreSQL Trigram/FTS search, and Telegram/Discord community messaging.",
  },
]

export default function ToolsHubPage() {
  const [activeInstitutionId, setActiveInstitutionId] = useState("")
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL")
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [activeTab, setActiveTab] = useState<"catalog" | "playground" | "docs">("catalog")
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null)

  // API Playground State
  const [playgroundEndpoint, setPlaygroundEndpoint] = useState<string>("/api/v1/tools")
  const [playgroundMethod, setPlaygroundMethod] = useState<"GET" | "POST">("GET")
  const [playgroundPayload, setPlaygroundPayload] = useState<string>('{\n  "assessment_type": "MCQ",\n  "topic": "Microservices Resiliency",\n  "count": 2,\n  "difficulty": "MEDIUM"\n}')
  const [playgroundResponse, setPlaygroundResponse] = useState<any>(null)
  const [isPlaying, setIsPlaying] = useState<boolean>(false)

  const { data: ownedInstitutions = [] } = useQuery<any[]>({
    queryKey: ["tools-hub-institutions"],
    queryFn: async () => {
      const response = await apiClient.get<any, ApiResponse<any[]>>("/institutions/my")
      return Array.isArray(response.data) ? response.data : []
    },
  })

  useEffect(() => {
    if (ownedInstitutions.length === 0) return
    const savedId = localStorage.getItem("learniox_active_institution_id")
    const selectedId = ownedInstitutions.some((institution) => institution.id === savedId)
      ? savedId!
      : ownedInstitutions[0].id
    localStorage.setItem("learniox_active_institution_id", selectedId)
    setActiveInstitutionId(selectedId)
  }, [ownedInstitutions])

  // Fetch dynamic tools catalog from API Gateway registry
  const { data: registryData, isLoading, refetch } = useQuery<ToolsHubData>({
    queryKey: ["tools-hub-registry"],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<ToolsHubData>>("/tools")
        return res.data || { total_tools: FALLBACK_TOOLS.length, tools: FALLBACK_TOOLS }
      } catch (e) {
        return { total_tools: FALLBACK_TOOLS.length, tools: FALLBACK_TOOLS }
      }
    },
  })

  const toolsList: ToolItem[] = useMemo(() => {
    return registryData?.tools && registryData.tools.length > 0
      ? registryData.tools
      : FALLBACK_TOOLS
  }, [registryData])

  const categories = [
    { id: "ALL", label: "All Modular Tools" },
    { id: "AI_ASSESSMENT_AND_RAG", label: "AI & Intelligence" },
    { id: "REAL_TIME_MEDIA", label: "Live Classroom & Media" },
    { id: "LMS_CORE_COMMUNITY_PAYMENTS", label: "Core Ed-Tech OS" },
  ]

  const filteredTools = useMemo(() => {
    return toolsList.filter((tool) => {
      const matchesCategory =
        selectedCategory === "ALL" || tool.category === selectedCategory
      const matchesSearch =
        searchQuery === "" ||
        tool.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tool.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tool.capabilities.some((c) =>
          c.toLowerCase().includes(searchQuery.toLowerCase())
        )
      return matchesCategory && matchesSearch
    })
  }, [toolsList, selectedCategory, searchQuery])

  const handleCopyCode = (text: string, id: string) => {
    navigator.clipboard.writeText(text)
    setCopiedSnippet(id)
    toast.success("Code snippet copied to clipboard!")
    setTimeout(() => setCopiedSnippet(null), 2000)
  }

  const handleExecutePlayground = async () => {
    setIsPlaying(true)
    setPlaygroundResponse(null)
    const toastId = toast.loading(`Executing ${playgroundMethod} ${playgroundEndpoint}...`)
    try {
      let res: any
      if (playgroundMethod === "GET") {
        res = await apiClient.get(playgroundEndpoint.replace(/^\/api\/v1/, ""))
      } else {
        const parsed = JSON.parse(playgroundPayload)
        res = await apiClient.post(playgroundEndpoint.replace(/^\/api\/v1/, ""), parsed)
      }
      setPlaygroundResponse(res?.data || res)
      toast.success("Request executed successfully!", { id: toastId })
    } catch (err: any) {
      setPlaygroundResponse({
        error: true,
        message: err?.response?.data?.message || err?.message || "Execution error",
        status: err?.response?.status || 500,
        details: err?.response?.data?.error || null,
      })
      toast.error("Endpoint returned error response", { id: toastId })
    } finally {
      setIsPlaying(false)
    }
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="relative flex h-svh flex-col overflow-hidden bg-background text-foreground font-sans">
        <AppTopBar title="Tools Hub" />

        {/* Scrollable Main Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
          
          {/* ========================================================================= */}
          {/* 1. HERO HEADER                                                            */}
          {/* ========================================================================= */}
          <div className="max-w-7xl mx-auto space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-6">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground font-black shadow-xs">
                    <Boxes className="size-5" />
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                    LearnioX Tools Hub
                  </h1>
                  <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500 border border-emerald-500/20">
                    Live Registry
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
                  Explore and integrate LearnioX independent microservice capabilities as standalone developer APIs or unified Ed-Tech modules. Structured like AWS Services and Odoo Modular Apps.
                </p>
              </div>

              {/* View Switcher Tabs */}
              <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card p-1 shadow-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab("catalog")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer",
                    activeTab === "catalog"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Boxes className="size-3.5" />
                  <span>Tools Catalog</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("playground")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer",
                    activeTab === "playground"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Terminal className="size-3.5" />
                  <span>API Playground</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("docs")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer",
                    activeTab === "docs"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <BookOpen className="size-3.5" />
                  <span>Integration Docs</span>
                </button>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-border/80 bg-card/60 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-[11px] font-semibold">Registered Tools</span>
                  <Boxes className="size-3.5 text-primary" />
                </div>
                <p className="text-xl font-black text-foreground">{toolsList.length}</p>
                <span className="text-[10px] text-muted-foreground">Standalone modular microservices</span>
              </div>
              <div className="rounded-xl border border-border/80 bg-card/60 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-[11px] font-semibold">Active Capabilities</span>
                  <Zap className="size-3.5 text-amber-400" />
                </div>
                <p className="text-xl font-black text-foreground">
                  {toolsList.reduce((acc, t) => acc + t.capabilities.length, 0)}
                </p>
                <span className="text-[10px] text-muted-foreground">Granular endpoints & workers</span>
              </div>
              <div className="rounded-xl border border-border/80 bg-card/60 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-[11px] font-semibold">Ingress Gateway</span>
                  <Server className="size-3.5 text-blue-400" />
                </div>
                <p className="text-xl font-black text-foreground">:8080 BFF</p>
                <span className="text-[10px] text-blue-400 font-medium">Edge JWT & Redis rate limits</span>
              </div>
              <div className="rounded-xl border border-border/80 bg-card/60 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-[11px] font-semibold">Auth Protocols</span>
                  <Key className="size-3.5 text-emerald-400" />
                </div>
                <p className="text-xl font-black text-foreground">JWT & API-Key</p>
                <span className="text-[10px] text-emerald-400 font-medium">Multi-tenant RBAC secured</span>
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* TAB 1: TOOLS CATALOG VIEW                                                 */}
          {/* ========================================================================= */}
          {activeTab === "catalog" && (
            <div className="max-w-7xl mx-auto space-y-6">
              
              {/* Category Filter Pills & Search */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border",
                        selectedCategory === cat.id
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-card text-muted-foreground border-border hover:text-foreground hover:bg-secondary"
                      )}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[240px]">
                  <Search className="absolute left-3 top-2.5 size-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search capabilities or tools..."
                    className="w-full rounded-xl border border-border bg-card pl-9 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Tools Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 space-y-4 shadow-xs hover:border-primary/50 transition-all group"
                  >
                    <div className="space-y-3">
                      {/* Card Header: Icon, Name, Version & Route */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                            {tool.category === "AI_ASSESSMENT_AND_RAG" ? (
                              <Sparkles className="size-4" />
                            ) : tool.category === "REAL_TIME_MEDIA" ? (
                              <Radio className="size-4" />
                            ) : (
                              <Cpu className="size-4" />
                            )}
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                              {tool.name}
                            </h3>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {tool.route_prefix}{"/"}{"*"}
                            </span>
                          </div>
                        </div>

                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground border border-border">
                          v{tool.version}
                        </span>
                      </div>

                      {/* Tool Description */}
                      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                        {tool.description || `Modular service plugin providing ${tool.capabilities.length} autonomous capabilities.`}
                      </p>

                      {/* Capabilities Tag List */}
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Capabilities ({tool.capabilities.length}):
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {tool.capabilities.map((cap) => (
                            <span
                              key={cap}
                              className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-secondary/80 text-foreground border border-border/50"
                            >
                              {cap}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Card Footer: Auth badges & actions */}
                    <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <ShieldCheck className="size-3 text-emerald-400" />
                        <span>{tool.auth_methods.join(" • ")}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setPlaygroundEndpoint(`${tool.route_prefix}/health`)
                          setPlaygroundMethod("GET")
                          setActiveTab("playground")
                        }}
                        className="flex items-center gap-1 text-xs font-bold text-primary hover:underline cursor-pointer"
                      >
                        <span>Test API</span>
                        <ArrowRight className="size-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: LIVE API PLAYGROUND & TESTER                                       */}
          {/* ========================================================================= */}
          {activeTab === "playground" && (
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="rounded-2xl border border-border/80 bg-card p-6 space-y-5 shadow-xs">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Interactive Tools API Sandbox
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Test live microservice endpoints through the API Gateway. AI requests run in the selected institution's workspace and follow its AI setting.
                  </p>
                </div>

                <div className="block space-y-1.5 text-xs">
                  <span className="font-semibold text-foreground">Institution workspace</span>
                  <Select
                    value={activeInstitutionId || undefined}
                    onValueChange={(nextId) => {
                      setActiveInstitutionId(nextId)
                      if (nextId) localStorage.setItem("learniox_active_institution_id", nextId)
                    }}
                    disabled={ownedInstitutions.length === 0}
                  >
                    <SelectTrigger className="w-full rounded-xl">
                      <SelectValue placeholder="No institution available" />
                    </SelectTrigger>
                    <SelectContent>
                      {ownedInstitutions.map((institution) => (
                        <SelectItem key={institution.id} value={institution.id}>
                          {institution.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Endpoint Selector & Method */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Select
                    value={playgroundMethod}
                    onValueChange={(val) => setPlaygroundMethod(val as "GET" | "POST")}
                  >
                    <SelectTrigger className="sm:w-28 rounded-xl bg-secondary font-bold text-foreground">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GET">GET</SelectItem>
                      <SelectItem value="POST">POST</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="flex-1 relative">
                    <input
                      type="text"
                      value={playgroundEndpoint}
                      onChange={(e) => setPlaygroundEndpoint(e.target.value)}
                      placeholder="/api/v1/tools"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground outline-none focus:border-primary"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleExecutePlayground}
                    disabled={isPlaying}
                    className="flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-2 text-xs font-bold shadow-xs hover:bg-primary/90 transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {isPlaying ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Send className="size-3.5" />
                    )}
                    <span>Send Request</span>
                  </button>
                </div>

                {/* Preset Endpoints Chips */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase mr-1">
                    Presets:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaygroundEndpoint("/api/v1/tools")
                      setPlaygroundMethod("GET")
                    }}
                    className="font-mono text-[10px] px-2.5 py-1 rounded-lg bg-secondary hover:bg-secondary/80 text-foreground transition-colors cursor-pointer"
                  >
                    GET /api/v1/tools
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaygroundEndpoint("/api/v1/courses/trending")
                      setPlaygroundMethod("GET")
                    }}
                    className="font-mono text-[10px] px-2.5 py-1 rounded-lg bg-secondary hover:bg-secondary/80 text-foreground transition-colors cursor-pointer"
                  >
                    GET /api/v1/courses/trending
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaygroundEndpoint("/api/v1/ai/assessments/generate")
                      setPlaygroundMethod("POST")
                      setPlaygroundPayload('{\n  "assessment_type": "MCQ",\n  "topic": "Microservices Architecture",\n  "count": 2,\n  "difficulty": "MEDIUM"\n}')
                    }}
                    className="font-mono text-[10px] px-2.5 py-1 rounded-lg bg-secondary hover:bg-secondary/80 text-foreground transition-colors cursor-pointer"
                  >
                    POST /api/v1/ai/assessments/generate
                  </button>
                </div>

                {/* POST Payload Editor */}
                {playgroundMethod === "POST" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-foreground">
                      JSON Request Body:
                    </label>
                    <textarea
                      value={playgroundPayload}
                      onChange={(e) => setPlaygroundPayload(e.target.value)}
                      rows={6}
                      className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs text-foreground outline-none focus:border-primary resize-y"
                    />
                  </div>
                )}

                {/* Response Viewer */}
                {playgroundResponse && (
                  <div className="space-y-2 pt-2 border-t border-border/80">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5 text-emerald-400" />
                        <span>Live Gateway Response:</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCode(
                            JSON.stringify(playgroundResponse, null, 2),
                            "resp"
                          )
                        }
                        className="flex items-center gap-1 text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {copiedSnippet === "resp" ? (
                          <Check className="size-3 text-emerald-400" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        <span>Copy JSON</span>
                      </button>
                    </div>
                    <pre className="rounded-xl border border-border bg-background/90 p-4 font-mono text-xs text-foreground overflow-x-auto max-h-96">
                      {JSON.stringify(playgroundResponse, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: STANDALONE INTEGRATION DOCS & CODE EXAMPLES                       */}
          {/* ========================================================================= */}
          {activeTab === "docs" && (
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="rounded-2xl border border-border/80 bg-card p-6 space-y-6 shadow-xs">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Standalone Developer Integration
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    LearnioX modules can be consumed independently from external apps, Python scripts, or Next.js frontends. Institution scoped AI calls require a JWT and the institution UUID in the X-Institution-ID header.
                  </p>
                </div>

                {/* Example 1: cURL */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold font-mono text-primary">
                      1. cURL — Generate AI Quiz Standalone
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyCode(
                          `curl -X POST http://localhost/api/v1/ai/assessments/generate \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer <YOUR_JWT_TOKEN>" \\\n  -H "X-Institution-ID: <YOUR_INSTITUTION_UUID>" \\\n  -d '{\n    "assessment_type": "MCQ",\n    "topic": "Kubernetes Self-Healing",\n    "count": 3,\n    "difficulty": "HARD"\n  }'`,
                          "curl"
                        )
                      }
                      className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {copiedSnippet === "curl" ? (
                        <Check className="size-3 text-emerald-400" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      <span>Copy</span>
                    </button>
                  </div>
                  <pre className="rounded-xl bg-background p-3.5 font-mono text-xs text-foreground border border-border overflow-x-auto">
{`curl -X POST http://localhost/api/v1/ai/assessments/generate \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer <YOUR_JWT_TOKEN>" \\\n  -H "X-Institution-ID: <YOUR_INSTITUTION_UUID>" \\
  -d '{
    "assessment_type": "MCQ",
    "topic": "Kubernetes Self-Healing",
    "count": 3,
    "difficulty": "HARD"
  }'`}
                  </pre>
                </div>

                {/* Example 2: Python requests */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold font-mono text-primary">
                      2. Python — Socratic AI Doubt Tutor Query
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyCode(
                          `import requests\n\nres = requests.post(\n    "http://localhost/api/v1/ai/tutor/ask",\n    headers={"Authorization": "Bearer <YOUR_JWT>", "X-Institution-ID": "<YOUR_INSTITUTION_UUID>"},\n    json={\n        "student_question": "How does eBPF kernel tracing prevent agent deadlocks?",\n        "course_id": "course-123",\n        "lesson_id": "les-456"\n    }\n)\nprint(res.json())`,
                          "python"
                        )
                      }
                      className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {copiedSnippet === "python" ? (
                        <Check className="size-3 text-emerald-400" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      <span>Copy</span>
                    </button>
                  </div>
                  <pre className="rounded-xl bg-background p-3.5 font-mono text-xs text-foreground border border-border overflow-x-auto">
{`import requests

res = requests.post(
    "http://localhost/api/v1/ai/tutor/ask",
    headers={"Authorization": "Bearer <YOUR_JWT>", "X-Institution-ID": "<YOUR_INSTITUTION_UUID>"},
    json={
        "student_question": "How does eBPF kernel tracing prevent agent deadlocks?",
        "course_id": "course-123",
        "lesson_id": "les-456"
    }
)
print(res.json())`}
                  </pre>
                </div>
              </div>
            </div>
          )}

        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
