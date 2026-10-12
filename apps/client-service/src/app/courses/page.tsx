"use client"

import React, { useState, useMemo, useEffect, Suspense } from "react"
import Link from "next/link"
import { useSearchParams, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { apiClient, ApiResponse } from "@/lib/api"
import { useCourses, Course } from "@/hooks/useCourses"
import { AppSidebar } from "@/components/app-sidebar"
import { NavUser } from "@/components/nav-user"
import { CourseFeedItem } from "@/components/dashboard/course-feed-item"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import {
  Search,
  Filter,
  Sparkles,
  Layers,
  ChevronLeft,
  ChevronRight,
  X,
  SlidersHorizontal,
  RotateCcw,
  BookOpen,
  GraduationCap,
} from "lucide-react"
import { cn } from "@/lib/utils"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

// Comprehensive course catalog data for exploration
const CATALOG_COURSES: Course[] = [
  {
    id: "c1",
    institution_id: "inst-1",
    title: "Full-Stack Web Development & Microservices Mastery",
    slug: "full-stack-microservices",
    subtitle: "Build production multi-tenant architectures with Next.js 14, Python FastAPI, PostgreSQL, Redis and Docker.",
    level: "INTERMEDIATE",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 8,
    total_lessons: 32,
    created_at: new Date().toISOString(),
  },
  {
    id: "c2",
    institution_id: "inst-1",
    title: "Applied AI, LLMs & Retrieval Augmented Generation (RAG)",
    slug: "applied-ai-llm-rag",
    subtitle: "Master enterprise embeddings, vector databases, LangChain pipelines, fine-tuning and agentic AI systems.",
    level: "ADVANCED",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 6,
    total_lessons: 24,
    created_at: new Date().toISOString(),
  },
  {
    id: "c3",
    institution_id: "inst-2",
    title: "Distributed Systems & Cloud DevOps Engineering",
    slug: "distributed-systems-devops",
    subtitle: "Kubernetes orchestration, CI/CD automated deployment pipelines, Nginx ingress proxy, and observability.",
    level: "ALL LEVELS",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 7,
    total_lessons: 28,
    created_at: new Date().toISOString(),
  },
  {
    id: "c4",
    institution_id: "inst-2",
    title: "High Performance Database Design & Indexing",
    slug: "high-performance-database-design",
    subtitle: "PostgreSQL 16 optimization, async SQLAlchemy 2.0 sessions, query execution plan analysis, and caching.",
    level: "INTERMEDIATE",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 5,
    total_lessons: 18,
    created_at: new Date().toISOString(),
  },
  {
    id: "c5",
    institution_id: "inst-1",
    title: "Modern React & Next.js App Router Architecture",
    slug: "modern-react-nextjs",
    subtitle: "Deep dive into Server Components, TanStack Query, Redux Toolkit, and Tailwind CSS design systems.",
    level: "BEGINNER",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 6,
    total_lessons: 26,
    created_at: new Date().toISOString(),
  },
  {
    id: "c6",
    institution_id: "inst-3",
    title: "Cybersecurity & Multi-Tenant Authorization (RBAC/ABAC)",
    slug: "cybersecurity-auth-rbac",
    subtitle: "Implement strict HttpOnly dual-cookie JWT rotation, OAuth2 SSO, Casbin authorization, and audit logging.",
    level: "ADVANCED",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 5,
    total_lessons: 20,
    created_at: new Date().toISOString(),
  },
  {
    id: "c7",
    institution_id: "inst-3",
    title: "Data Structures & Algorithmic Problem Solving",
    slug: "data-structures-algorithms",
    subtitle: "Master graph algorithms, dynamic programming, tree traversals, and algorithmic complexity optimizations.",
    level: "INTERMEDIATE",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 8,
    total_lessons: 36,
    created_at: new Date().toISOString(),
  },
  {
    id: "c8",
    institution_id: "inst-2",
    title: "Event-Driven Microservices with Apache Kafka & Redis",
    slug: "event-driven-microservices-kafka",
    subtitle: "Stream processing, pub/sub topologies, consumer group scalability, and message idempotency.",
    level: "ADVANCED",
    access_type: "FREE",
    status: "ACTIVE",
    price: 0,
    currency: "USD",
    total_modules: 6,
    total_lessons: 22,
    created_at: new Date().toISOString(),
  },
]

const LEVELS = ["ALL", "BEGINNER", "INTERMEDIATE", "ADVANCED"]

const ITEMS_PER_PAGE = 4

const TRACK_MAP: Record<string, { category: string; title: string }> = {
  "full-stack": { category: "full-stack", title: "Full-Stack Web Development" },
  "ai-ml": { category: "ai-ml", title: "Artificial Intelligence & ML" },
  "cloud-devops": { category: "cloud-devops", title: "Cloud & DevOps Engineering" },
  "cybersecurity": { category: "cybersecurity", title: "Cybersecurity & Authorization" },
  "quantum-computing": { category: "quantum-computing", title: "Quantum Computing & Hardware" },
  "databases": { category: "databases", title: "Database Systems & Internals" },
  "dsa": { category: "dsa", title: "Data Structures & Algorithms" },
  // Aliases for backward compatibility
  "fullstack": { category: "full-stack", title: "Full-Stack Web Development" },
  "genai": { category: "ai-ml", title: "Artificial Intelligence & ML" },
  "cloud": { category: "cloud-devops", title: "Cloud & DevOps Engineering" },
  "security": { category: "cybersecurity", title: "Cybersecurity & Authorization" },
  "quantum": { category: "quantum-computing", title: "Quantum Computing & Hardware" },
}

function CoursesContent() {
  const searchParams = useSearchParams()
  const router = useRouter()

  const trackParam = searchParams.get("track")
  const activeTrackInfo = trackParam && TRACK_MAP[trackParam] ? TRACK_MAP[trackParam] : null

  const initialSearch = searchParams.get("search") || ""
  const initialCategory = searchParams.get("category") || (activeTrackInfo ? activeTrackInfo.category : "all")
  const initialLevel = searchParams.get("level")?.toUpperCase() || "ALL"
  const initialPrice = (searchParams.get("price") as any) || "ALL"
  const initialSort = (searchParams.get("sort") as any) || "POPULAR"

  const [searchQuery, setSearchQuery] = useState(initialSearch)
  const [selectedCategory, setSelectedCategory] = useState(initialCategory)
  const [selectedLevel, setSelectedLevel] = useState(initialLevel)
  const [selectedPrice, setSelectedPrice] = useState<"ALL" | "FREE" | "UNDER_50" | "50_TO_100" | "OVER_100">(initialPrice)
  const [selectedSort, setSelectedSort] = useState<"POPULAR" | "NEWEST" | "PRICE_ASC" | "PRICE_DESC">(initialSort)
  const [selectedDuration, setSelectedDuration] = useState<"ALL" | "SHORT" | "MEDIUM" | "COMPREHENSIVE">("ALL")
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)

  // API courses query with fallback to rich catalog
  const { courses: apiCourses, isLoading } = useCourses({
    search: searchQuery,
  })

  // Dynamic course categories fetched directly from PostgreSQL database
  const { data: dbCategories = [] } = useQuery({
    queryKey: ['course-categories'],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<any>>('/categories')
        return Array.isArray(res.data) ? res.data : (res.data?.items || [])
      } catch {
        return []
      }
    },
  })

  // Keep URL parameters in sync smoothly without full page refresh
  useEffect(() => {
    const params = new URLSearchParams()
    if (searchQuery.trim()) params.set("search", searchQuery.trim())
    if (selectedCategory !== "all") params.set("category", selectedCategory)
    if (selectedLevel !== "ALL") params.set("level", selectedLevel)
    if (selectedPrice !== "ALL") params.set("price", selectedPrice)
    if (selectedSort !== "POPULAR") params.set("sort", selectedSort)

    const queryString = params.toString()
    const newPath = queryString ? `/courses?${queryString}` : "/courses"
    window.history.replaceState(null, "", newPath)
  }, [searchQuery, selectedCategory, selectedLevel, selectedPrice, selectedSort])

  const allCourses = useMemo(() => {
    return apiCourses && apiCourses.length > 0 ? apiCourses : CATALOG_COURSES
  }, [apiCourses])

  // Dynamic categories list with live course counts derived directly from PostgreSQL
  const categoriesList = useMemo(() => {
    const list = [
      { id: "all", label: "All Categories", count: allCourses.length },
    ]
    if (dbCategories.length > 0) {
      dbCategories.forEach((cat: any) => {
        const slug = cat.slug
        const count = allCourses.filter((course) => {
          return (
            (course as any).category_slug === slug ||
            (course as any).category_id === cat.id ||
            (slug === "full-stack" && (course.title.toLowerCase().includes("full-stack") || course.title.toLowerCase().includes("react"))) ||
            (slug === "ai-ml" && (course.title.toLowerCase().includes("ai") || course.title.toLowerCase().includes("rag"))) ||
            (slug === "cloud-devops" && (course.title.toLowerCase().includes("cloud") || course.title.toLowerCase().includes("kafka"))) ||
            (slug === "databases" && course.title.toLowerCase().includes("database")) ||
            (slug === "cybersecurity" && (course.title.toLowerCase().includes("security") || course.title.toLowerCase().includes("auth"))) ||
            (slug === "quantum-computing" && course.title.toLowerCase().includes("quantum")) ||
            (slug === "dsa" && (course.title.toLowerCase().includes("structures") || course.title.toLowerCase().includes("algorithms")))
          )
        }).length
        list.push({ id: slug, label: cat.name, count })
      })
    }
    return list
  }, [dbCategories, allCourses])

  // Filter courses by search, category, level, price, and duration
  const filteredCourses = useMemo(() => {
    let result = allCourses.filter((course) => {
      // Search matching
      const matchesSearch =
        searchQuery.trim() === "" ||
        course.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        course.subtitle?.toLowerCase().includes(searchQuery.toLowerCase())

      // Level matching
      const matchesLevel =
        selectedLevel === "ALL" ||
        course.level?.toUpperCase() === selectedLevel ||
        course.level === "ALL LEVELS"

      // Dynamic Category matching against database slugs
      let matchesCategory = true
      if (selectedCategory !== "all") {
        matchesCategory =
          (course as any).category_slug === selectedCategory ||
          (course as any).category_id === selectedCategory ||
          (selectedCategory === "full-stack" && (course.title.toLowerCase().includes("full-stack") || course.title.toLowerCase().includes("react"))) ||
          (selectedCategory === "ai-ml" && (course.title.toLowerCase().includes("ai") || course.title.toLowerCase().includes("rag"))) ||
          (selectedCategory === "cloud-devops" && (course.title.toLowerCase().includes("cloud") || course.title.toLowerCase().includes("kafka"))) ||
          (selectedCategory === "databases" && course.title.toLowerCase().includes("database")) ||
          (selectedCategory === "cybersecurity" && (course.title.toLowerCase().includes("security") || course.title.toLowerCase().includes("auth"))) ||
          (selectedCategory === "quantum-computing" && course.title.toLowerCase().includes("quantum")) ||
          (selectedCategory === "dsa" && (course.title.toLowerCase().includes("structures") || course.title.toLowerCase().includes("algorithms")))
      }

      // Price matching
      let matchesPrice = true
      const price = course.price ?? 0
      if (selectedPrice === "FREE") matchesPrice = price === 0
      else if (selectedPrice === "UNDER_50") matchesPrice = price > 0 && price <= 50
      else if (selectedPrice === "50_TO_100") matchesPrice = price > 50 && price <= 100
      else if (selectedPrice === "OVER_100") matchesPrice = price > 100

      // Duration matching
      let matchesDuration = true
      const lessons = course.total_lessons ?? 0
      if (selectedDuration === "SHORT") matchesDuration = lessons <= 10
      else if (selectedDuration === "MEDIUM") matchesDuration = lessons > 10 && lessons <= 25
      else if (selectedDuration === "COMPREHENSIVE") matchesDuration = lessons > 25

      return matchesSearch && matchesLevel && matchesCategory && matchesPrice && matchesDuration
    })

    // Sort order
    if (selectedSort === "PRICE_ASC") {
      result = [...result].sort((a, b) => (a.price ?? 0) - (b.price ?? 0))
    } else if (selectedSort === "PRICE_DESC") {
      result = [...result].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
    } else if (selectedSort === "NEWEST") {
      result = [...result].sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime())
    }

    return result
  }, [allCourses, searchQuery, selectedCategory, selectedLevel, selectedPrice, selectedDuration, selectedSort])

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredCourses.length / ITEMS_PER_PAGE))
  const paginatedCourses = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
    return filteredCourses.slice(startIndex, startIndex + ITEMS_PER_PAGE)
  }, [filteredCourses, currentPage])

  // Reset page when filters change
  const handleCategoryChange = (catId: string) => {
    setSelectedCategory(catId)
    setCurrentPage(1)
  }

  const handleLevelChange = (level: string) => {
    setSelectedLevel(level)
    setCurrentPage(1)
  }

  const handleResetFilters = () => {
    setSearchQuery("")
    setSelectedCategory("all")
    setSelectedLevel("ALL")
    setSelectedPrice("ALL")
    setSelectedSort("POPULAR")
    setSelectedDuration("ALL")
    setCurrentPage(1)
  }

  const hasActiveFilters =
    searchQuery !== "" ||
    selectedCategory !== "all" ||
    selectedLevel !== "ALL" ||
    selectedPrice !== "ALL" ||
    selectedDuration !== "ALL" ||
    selectedSort !== "POPULAR"

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        {/* Top-Right Corner Floating Avatar (No Top Navbar) */}
        <div className="absolute top-4 right-4 sm:right-6 z-30 flex items-center gap-3">
          <NavUser />
        </div>

        {/* Main Content Area */}
        <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-16 space-y-10">
          
          {/* 1. HERO HEADER: Centered Title & Subtitle */}
          <section className="text-center space-y-2 max-w-3xl mx-auto pt-2">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-foreground font-sans">
              Explore Courses Across the Universe
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Discover verified curriculum, developer certifications, and multi-tenant engineering tracks.
            </p>
          </section>

          {/* 2. CENTERED SEARCH BAR */}
          <section className="w-full max-w-2xl mx-auto">
            <div className="relative flex items-center w-full rounded-2xl border border-border/80 bg-card p-1.5 shadow-sm transition-all focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
              <div className="flex size-9 items-center justify-center text-muted-foreground pl-2">
                <Search className="size-4.5" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setCurrentPage(1)
                }}
                placeholder="Search courses, topics, tech stacks, or keywords..."
                className="w-full bg-transparent px-3 py-2 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none font-sans"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="mr-2 rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          </section>

          {/* 3. MAIN SPLIT SECTION: Left Filter Panel + Right Course Cards List */}
          {/* Mobile Filter Toggle Button */}
          <div className="flex lg:hidden items-center justify-between bg-card p-3 rounded-xl border border-border/80 shadow-xs">
            <button
              type="button"
              onClick={() => setIsMobileFiltersOpen(!isMobileFiltersOpen)}
              className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer"
            >
              <SlidersHorizontal className="size-4 text-primary" />
              <span>{isMobileFiltersOpen ? "Hide Filters" : "Filter & Sort Courses"}</span>
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[11px] text-muted-foreground hover:text-primary cursor-pointer"
              >
                Reset All
              </button>
            )}
          </div>

          {/* 3. MAIN SPLIT SECTION: Left Filter Panel + Right Course Cards List */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* LEFT: Faceted Filter Sidebar */}
            <aside
              className={cn(
                "space-y-6 rounded-2xl border border-border/80 bg-card/60 p-5 shadow-xs lg:col-span-4 xl:col-span-3",
                isMobileFiltersOpen ? "block" : "hidden lg:block"
              )}
            >
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="size-4 text-primary" />
                  <h2 className="text-sm font-bold text-foreground font-sans">Faceted Filters</h2>
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Sort Order */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground/90 font-sans">
                  Sort Order
                </span>
                <Select
                  value={selectedSort}
                  onValueChange={(val) => {
                    setSelectedSort(val as "POPULAR" | "NEWEST" | "PRICE_ASC" | "PRICE_DESC")
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger className="w-full h-9 rounded-lg border-border bg-background px-3 py-2 text-xs font-medium text-foreground shadow-xs hover:border-primary/50 transition-colors">
                    <SelectValue placeholder="Select sort order">
                      {selectedSort === "POPULAR"
                        ? "Most Popular"
                        : selectedSort === "NEWEST"
                        ? "Newest Curricula"
                        : selectedSort === "PRICE_ASC"
                        ? "Price: Low to High"
                        : "Price: High to Low"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border shadow-lg">
                    <SelectItem value="POPULAR">Most Popular</SelectItem>
                    <SelectItem value="NEWEST">Newest Curricula</SelectItem>
                    <SelectItem value="PRICE_ASC">Price: Low to High</SelectItem>
                    <SelectItem value="PRICE_DESC">Price: High to Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Categories */}
              <div className="space-y-2 pt-3 border-t border-border/60">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground/90 font-sans">
                  Categories
                </span>
                <div className="space-y-1">
                  {categoriesList.map((cat) => {
                    const isSelected = selectedCategory === cat.id
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleCategoryChange(cat.id)}
                        className={cn(
                          "w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer",
                          isSelected
                            ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                        )}
                      >
                        <span className="truncate">{cat.label}</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.2 text-[10px]",
                            isSelected
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : "bg-secondary text-muted-foreground"
                          )}
                        >
                          {cat.count}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Difficulty Level */}
              <div className="space-y-2 pt-3 border-t border-border/60">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground/90 font-sans">
                  Difficulty Level
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {LEVELS.map((lvl) => {
                    const isSelected = selectedLevel === lvl
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => handleLevelChange(lvl)}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer border",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary font-semibold shadow-xs"
                            : "bg-secondary/60 text-muted-foreground border-border hover:bg-secondary hover:text-foreground"
                        )}
                      >
                        {lvl === "ALL" ? "All Levels" : lvl.charAt(0) + lvl.slice(1).toLowerCase()}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Price Range */}
              <div className="space-y-2 pt-3 border-t border-border/60">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground/90 font-sans">
                  Pricing Tier
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "ALL", label: "All Prices" },
                    { id: "FREE", label: "Free" },
                    { id: "UNDER_50", label: "< $50" },
                    { id: "50_TO_100", label: "$50–$100" },
                    { id: "OVER_100", label: "$100+" },
                  ].map((p) => {
                    const isSelected = selectedPrice === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedPrice(p.id as any)
                          setCurrentPage(1)
                        }}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer border",
                          isSelected
                            ? "bg-amber-500 text-black border-amber-500 font-bold shadow-xs"
                            : "bg-secondary/60 text-muted-foreground border-border hover:bg-secondary hover:text-foreground"
                        )}
                      >
                        {p.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Curriculum Duration */}
              <div className="space-y-2 pt-3 border-t border-border/60">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground/90 font-sans">
                  Curriculum Length
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "ALL", label: "Any Length" },
                    { id: "SHORT", label: "< 10 Lessons" },
                    { id: "MEDIUM", label: "10–25 Lessons" },
                    { id: "COMPREHENSIVE", label: "25+ Lessons" },
                  ].map((d) => {
                    const isSelected = selectedDuration === d.id
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setSelectedDuration(d.id as any)
                          setCurrentPage(1)
                        }}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer border",
                          isSelected
                            ? "bg-purple-500 text-white border-purple-500 font-bold shadow-xs"
                            : "bg-secondary/60 text-muted-foreground border-border hover:bg-secondary hover:text-foreground"
                        )}
                      >
                        {d.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </aside>

            {/* RIGHT: Course Cards List (Vertical stack) */}
            <main className="lg:col-span-8 xl:col-span-9 space-y-4">
              {/* Personalized Track Alert Banner */}
              {activeTrackInfo && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl border border-primary/30 bg-primary/10 shadow-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-8 items-center justify-center rounded-lg bg-primary/20 text-primary shrink-0">
                      <Sparkles className="size-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-foreground">
                        Personalized For Your Learning Track: <span className="text-primary">{activeTrackInfo.title}</span>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Curriculum automatically filtered to match your selected career focus.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory("all")
                      const params = new URLSearchParams(searchParams.toString())
                      params.delete("track")
                      params.delete("category")
                      router.replace(`/courses${params.toString() ? `?${params.toString()}` : ""}`)
                    }}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer shrink-0 sm:self-center"
                  >
                    View All Categories
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground pb-1">
                <span>
                  Showing <strong>{filteredCourses.length === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filteredCourses.length)}</strong> of <strong>{filteredCourses.length}</strong> courses
                </span>

                {/* Active filter dismissible pills */}
                {hasActiveFilters && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedCategory !== "all" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 text-[10px] font-bold">
                        {categoriesList.find((c) => c.id === selectedCategory)?.label}
                        <button type="button" onClick={() => setSelectedCategory("all")} className="cursor-pointer hover:opacity-70"><X className="size-2.5" /></button>
                      </span>
                    )}
                    {selectedLevel !== "ALL" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary text-foreground border border-border text-[10px] font-bold">
                        {selectedLevel}
                        <button type="button" onClick={() => setSelectedLevel("ALL")} className="cursor-pointer hover:opacity-70"><X className="size-2.5" /></button>
                      </span>
                    )}
                    {selectedPrice !== "ALL" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[10px] font-bold">
                        {selectedPrice}
                        <button type="button" onClick={() => setSelectedPrice("ALL")} className="cursor-pointer hover:opacity-70"><X className="size-2.5" /></button>
                      </span>
                    )}
                    {selectedDuration !== "ALL" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 text-[10px] font-bold">
                        {selectedDuration}
                        <button type="button" onClick={() => setSelectedDuration("ALL")} className="cursor-pointer hover:opacity-70"><X className="size-2.5" /></button>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Course Items List */}
              {isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-36 rounded-xl border border-border bg-card animate-pulse"
                  />
                ))
              ) : filteredCourses.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center space-y-3">
                  <BookOpen className="mx-auto size-8 text-muted-foreground/60" />
                  <h3 className="text-sm font-bold text-foreground">No courses match your filter</h3>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Try clearing your search query or selecting a different category.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                    <span>Reset All Filters</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {paginatedCourses.map((course, idx) => (
                    <CourseFeedItem
                      key={course.id}
                      course={course}
                      index={(currentPage - 1) * ITEMS_PER_PAGE + idx}
                    />
                  ))}
                </div>
              )}

              {/* 4. BOTTOM PAGINATION BAR */}
              {filteredCourses.length > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-8 border-t border-border/60">
                  {/* Previous Button */}
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-medium text-foreground shadow-xs hover:bg-secondary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="size-3.5" />
                    <span>Previous</span>
                  </button>

                  {/* Numbered Page Buttons */}
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: totalPages }).map((_, i) => {
                      const pageNum = i + 1
                      const isCurrent = pageNum === currentPage
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => setCurrentPage(pageNum)}
                          className={cn(
                            "size-8 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                            isCurrent
                              ? "bg-primary text-primary-foreground shadow-xs scale-105"
                              : "border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
                          )}
                        >
                          {pageNum}
                        </button>
                      )
                    })}
                  </div>

                  {/* Next Button */}
                  <button
                    type="button"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-medium text-foreground shadow-xs hover:bg-secondary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span>Next</span>
                    <ChevronRight className="size-3.5" />
                  </button>
                </div>
              )}

            </main>

          </section>

        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

function CoursesFallback() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="size-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        <span className="text-xs text-muted-foreground font-mono">Loading Courses...</span>
      </div>
    </div>
  )
}

export default function CoursesPage() {
  return (
    <Suspense fallback={<CoursesFallback />}>
      <CoursesContent />
    </Suspense>
  )
}
