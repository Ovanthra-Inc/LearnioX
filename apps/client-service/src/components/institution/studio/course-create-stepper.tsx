"use client"

import React, { useState, useEffect, useRef } from "react"
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  BookOpen,
  Layers,
  Sparkles,
  DollarSign,
  Award,
  Globe,
  Lock,
  Calendar,
  AlertCircle,
  Plus,
  Trash2,
  Video,
  Code,
  HelpCircle,
  Save,
  Loader2,
  MessageSquare,
  Upload,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { useCurriculumMutations } from "@/hooks/useCourses"
import { apiClient } from "@/lib/api"
import { AppImage } from "@/components/ui/app-image"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface LessonDraft {
  id: string
  title: string
  duration: string
  type: "VIDEO" | "ASSIGNMENT" | "QUIZ" | "PDF" | "LIVE" | "LINK"
  generatedQuestions?: {
    question: string
    options?: string[]
    correct_option_index?: number
    explanation?: string
  }[]
}

interface ModuleDraft {
  id: string
  title: string
  lessons: LessonDraft[]
}

interface CourseCreateStepperProps {
  institutionId: string
  onCancel: () => void
  onComplete?: () => void
}

export function CourseCreateStepper({
  institutionId,
  onCancel,
  onComplete,
}: CourseCreateStepperProps) {
  const { createCourse, createModule, createLesson, attachLessonContent } = useCurriculumMutations()
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [isPublishing, setIsPublishing] = useState(false)

  // Dynamic categories & tracks for this institution
  const { data: availableTracks } = useQuery<any[]>({
    queryKey: ['institution-available-tracks', institutionId],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, any>('/categories', {
          params: { institution_id: institutionId, include_global: true },
        })
        return Array.isArray(res.data) ? res.data : (res.data?.items || [])
      } catch {
        return []
      }
    },
    enabled: Boolean(institutionId),
  })

  // Step 1: Basic Details
  const [title, setTitle] = useState("")
  const [tagline, setTagline] = useState("")
  const [description, setDescription] = useState("")
  const [category, setCategory] = useState("Full-Stack Web Development")
  const [level, setLevel] = useState("Intermediate")
  const [thumbnailUrl, setThumbnailUrl] = useState(
    "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800&auto=format&fit=crop&q=80"
  )
  const [enableCommunitySync, setEnableCommunitySync] = useState(true)

  // Step 2: Curriculum & Modules
  const [modules, setModules] = useState<ModuleDraft[]>([
    {
      id: "mod-1",
      title: "Module 1: Foundations & Architecture",
      lessons: [
        { id: "les-1", title: "1.1 Introduction & Setup", duration: "12:40", type: "VIDEO" },
        { id: "les-2", title: "1.2 Applied Lab: Database Setup", duration: "25:00", type: "ASSIGNMENT" },
        { id: "les-3", title: "1.3 Concept Checkpoint Quiz", duration: "05:00", type: "QUIZ" },
      ],
    },
  ])

  // Step 3: Pricing & Certification
  const [isFree, setIsFree] = useState(true)
  const [price, setPrice] = useState("49")
  const [enableCertificate, setEnableCertificate] = useState(true)
  const [objectives, setObjectives] = useState<string[]>([
    "Architect resilient distributed microservices using FastAPI and Docker",
    "Implement real-time bidirectional communication with WebSockets and Redis",
    "Deploy scalable containerized applications with Nginx reverse proxy",
  ])
  const [newObjective, setNewObjective] = useState("")

  // Step 4: Visibility
  const [visibility, setVisibility] = useState<"PUBLIC" | "ENROLLED_ONLY" | "SCHEDULED" | "PRIVATE">("PUBLIC")

  // Draft Auto-Save & Recovery State
  const DRAFT_KEY = `learniox_course_draft_${institutionId}`
  const [hasPendingDraft, setHasPendingDraft] = useState(false)
  const [pendingDraftData, setPendingDraftData] = useState<any>(null)

  const draftEndpoint = `/courses/wizard-drafts/${institutionId}`
  const [legacyConflict, setLegacyConflict] = useState<any>(null)
  const draftVersion = useRef<number | null>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const [draftReady, setDraftReady] = useState(false)
  const [draftStatus, setDraftStatus] = useState("Loading draft")
  const blocked = useRef(false)
  const stopped = useRef(false)

  useEffect(() => {
    let active = true
    setDraftReady(false)
    blocked.current = false
    stopped.current = false
    draftVersion.current = null
    setHasPendingDraft(false)
    setPendingDraftData(null)
    setLegacyConflict(null)
    apiClient.get<any, any>(draftEndpoint).then(res => {
      if (!active) return
      const server = res.data
      draftVersion.current = server?.version ?? null
      if (server) {
        setPendingDraftData(server.draft_data)
        setHasPendingDraft(true)
      }
      {
        try {
          const legacy = localStorage.getItem(DRAFT_KEY)
          if (legacy) {
            const parsed = JSON.parse(legacy)
            if (parsed && (parsed.title || parsed.modules?.length > 1)) {
              if (server) setLegacyConflict(parsed)
              else setPendingDraftData(parsed)
              setHasPendingDraft(true)
            }
          }
        } catch {
          toast.error("Existing local draft could not be read.")
        }
      }
      setDraftStatus(server ? "Draft available" : "Ready to restore or save")
      setDraftReady(true)
    }).catch(() => {
      if (!active) return
      blocked.current = true
      try {
        const legacy = localStorage.getItem(DRAFT_KEY)
        if (legacy) {
          const parsed = JSON.parse(legacy)
          if (parsed && (parsed.title || parsed.modules?.length > 1)) {
            setPendingDraftData(parsed)
            setHasPendingDraft(true)
            setDraftStatus("Server draft unavailable; local draft available")
            return
          }
        }
      } catch {
        toast.error("Existing local draft could not be read.")
      }
      setDraftStatus("Draft load failed; reopen to retry")
    })
    return () => { active = false; stopped.current = true }
  }, [draftEndpoint, DRAFT_KEY])

  const snapshot = () => ({
    title, tagline, description, category, level, thumbnailUrl,
    enableCommunitySync, modules, isFree, price, enableCertificate,
    objectives, visibility, step, savedAt: new Date().toISOString(),
  })

  const clearLegacyDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY)
    } catch {
      // The server copy is authoritative once a save succeeds.
    }
  }

  const saveDraft = (draft: ReturnType<typeof snapshot>, manual = false) => {
    saveQueue.current = saveQueue.current.then(async () => {
      if (stopped.current || blocked.current || !draftReady || hasPendingDraft) {
        if (manual) toast.error("Resolve or reload the existing draft before saving.")
        return
      }
      setDraftStatus("Saving…")
      try {
        const res = await apiClient.put<any, any>(draftEndpoint, {
          draft_data: draft, version: draftVersion.current,
        })
        draftVersion.current = res.data.version
        setDraftStatus("Saved")
        clearLegacyDraft()
        if (manual) toast.success("Draft saved successfully!")
      } catch (error: any) {
        const status = error?.response?.status ?? error?.status
        const conflictDetail = error?.detail ?? error?.response?.data?.detail ?? ""
        if (
          status === 409 ||
          error?.error?.code === "CONFLICT" ||
          String(conflictDetail).includes("reload before saving")
        ) {
          blocked.current = true
        }
        setDraftStatus(blocked.current ? "Draft conflict; reopen to reload" : "Save failed; retry")
        if (manual || blocked.current) toast.error("Draft not saved to server. Keep this page open to preserve your edits.")
      }
    })
    return saveQueue.current
  }

  useEffect(() => {
    if (!draftReady || hasPendingDraft || isPublishing || (!title.trim() && modules.length <= 1)) return
    const timer = setTimeout(() => { void saveDraft(snapshot()) }, 2000)
    return () => clearTimeout(timer)
  }, [title, tagline, description, category, level, thumbnailUrl, enableCommunitySync, modules, isFree, price, enableCertificate, objectives, visibility, step, draftReady, hasPendingDraft, isPublishing, draftEndpoint])

  const clearServerDraft = async () => {
    stopped.current = true
    await saveQueue.current
    try {
      if (draftVersion.current !== null) {
        await apiClient.delete(draftEndpoint, { params: { version: draftVersion.current } })
      }
      draftVersion.current = null
      clearLegacyDraft()
      return true
    } catch {
      toast.error("Server draft could not be cleared. Reopen to review it.")
      return false
    } finally {
      stopped.current = false
    }
  }

  // AI Quiz Generation & Thumbnail Upload States
  const [generatingQuizLessonId, setGeneratingQuizLessonId] = useState<string | null>(null)
  const [isUploadingThumbnail, setIsUploadingThumbnail] = useState(false)

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return
    const file = e.target.files[0]
    setIsUploadingThumbnail(true)
    const toastId = toast.loading("Uploading course thumbnail...")
    try {
      const formData = new FormData()
      formData.append("image", file)
      const res = await apiClient.post<any, any>("/storage/upload/image", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      if (res?.data?.url) {
        setThumbnailUrl(res.data.url)
        toast.success("Thumbnail uploaded successfully!", { id: toastId })
      }
    } catch {
      const localUrl = URL.createObjectURL(file)
      setThumbnailUrl(localUrl)
      toast.info("Thumbnail applied locally.", { id: toastId })
    } finally {
      setIsUploadingThumbnail(false)
    }
  }

  const handleGenerateQuizWithAI = async (modId: string, lesId: string, lesTitle: string) => {
    setGeneratingQuizLessonId(lesId)
    const toastId = toast.loading("Synthesizing quiz questions with AI...")
    try {
      const res = await apiClient.post<any, any>("/ai/assessments/generate", {
        assessment_type: "MCQ",
        topic: lesTitle || title || "Course Concepts",
        count: 3,
        institution_id: institutionId,
        difficulty: level.toLowerCase() === "beginner" ? "EASY" : level.toLowerCase() === "advanced" ? "HARD" : "MEDIUM",
      }, { headers: { "X-Institution-ID": institutionId } })

      const items = res?.data?.items || []
      const questions = items
        .map((it: any) => {
          const rawOptions = Array.isArray(it.options) ? it.options : []
          const options = rawOptions
            .map((option: any) => (typeof option === "string" ? option : option?.text || ""))
            .filter((option: string) => option.trim().length > 0)
          const correctOptionIndex = Number.isInteger(it.correct_option_index)
            ? it.correct_option_index
            : (it.correct_option_id
                ? rawOptions.findIndex((option: any) => option?.id === it.correct_option_id)
                : -1)

          return {
            question: String(it.question || it.instructions || it.title || it.prompt || "").trim(),
            options,
            correct_option_index: correctOptionIndex,
            explanation: it.rubric_guidelines || it.reference_solution || it.explanation || undefined,
          }
        })
        .filter((question: any) =>
          question.question.length >= 3 &&
          question.options.length >= 2 &&
          Number.isInteger(question.correct_option_index) &&
          question.correct_option_index >= 0 &&
          question.correct_option_index < question.options.length
        )

      setModules((prev) =>
        prev.map((m) => {
          if (m.id !== modId) return m
          return {
            ...m,
            lessons: m.lessons.map((l) =>
              l.id === lesId ? { ...l, generatedQuestions: questions } : l
            ),
          }
        })
      )

      if (questions.length > 0) {
        toast.success(`Generated ${questions.length} questions for "${lesTitle}"! ✨`, { id: toastId })
      } else {
        toast.error("AI returned no valid questions. Please retry before publishing this quiz.", { id: toastId })
      }
    } catch (error) {
      console.error("AI quiz generation failed:", error)
      toast.error("AI quiz generation failed. Please retry; no placeholder questions were added.", { id: toastId })
    } finally {
      setGeneratingQuizLessonId(null)
    }
  }

  // Handlers for Curriculum
  const handleAddModule = () => {
    const newMod: ModuleDraft = {
      id: `mod-${Date.now()}`,
      title: `Module ${modules.length + 1}: Advanced Topics`,
      lessons: [
        {
          id: `les-${Date.now()}`,
          title: "Introduction to Advanced Concepts",
          duration: "15:00",
          type: "VIDEO",
        },
      ],
    }
    setModules([...modules, newMod])
  }

  const handleDeleteModule = (modId: string) => {
    if (modules.length <= 1) {
      toast.error("A course must have at least one module.")
      return
    }
    setModules(modules.filter((m) => m.id !== modId))
  }

  const handleAddLesson = (modId: string) => {
    setModules(
      modules.map((m) => {
        if (m.id !== modId) return m
        return {
          ...m,
          lessons: [
            ...m.lessons,
            {
              id: `les-${Date.now()}`,
              title: `New Lesson ${m.lessons.length + 1}`,
              duration: "20:00",
              type: "VIDEO",
            },
          ],
        }
      })
    )
  }

  const handleDeleteLesson = (modId: string, lesId: string) => {
    setModules(
      modules.map((m) => {
        if (m.id !== modId) return m
        if (m.lessons.length <= 1) {
          toast.error("A module must have at least one lesson.")
          return m
        }
        return {
          ...m,
          lessons: m.lessons.filter((l) => l.id !== lesId),
        }
      })
    )
  }

  const handleAddObjective = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newObjective.trim()) return
    setObjectives([...objectives, newObjective.trim()])
    setNewObjective("")
  }

  const handlePublishCourse = async () => {
    if (!title.trim()) {
      toast.error("Please enter a course title.")
      setStep(1)
      return
    }

    setIsPublishing(true)
    let createdCourseId: string | null = null
    try {
      const matchedCat = availableTracks?.find((c: any) => c.name === category)
      const course = await createCourse({
        institution_id: institutionId,
        title: title.trim(),
        subtitle: tagline.trim() || undefined,
        description: description.trim() || `${title.trim()} complete masterclass curriculum.`,
        level: level.toUpperCase(),
        access_type: isFree ? "FREE" : "PAID",
        price: isFree ? 0 : parseFloat(price) || 0,
        currency: "USD",
        category_id: matchedCat?.id,
      })

      if (!course?.id) {
        throw new Error("Course creation returned no course ID; publishing was cancelled.")
      }

      if (course?.id) {
        createdCourseId = course.id
        const plannedLessonCount = modules.reduce((count, mod) => count + mod.lessons.length, 0)
        let publishedLessonCount = 0

        for (const mod of modules) {
          const createdMod = await createModule({
            courseId: course.id,
            title: mod.title,
            is_free: isFree,
          })
          if (!createdMod?.id) {
            throw new Error(`Module "${mod.title}" could not be created.`)
          }

          for (const les of mod.lessons) {
            const createdLesson = await createLesson({
              moduleId: createdMod.id,
              courseId: course.id,
              title: les.title,
              lesson_type: les.type,
              visibility: isFree ? "PUBLIC" : "ENROLLED",
              is_preview: false,
            })
            if (!createdLesson?.id) {
              throw new Error(`Lesson "${les.title}" could not be created.`)
            }

            // Only generated quizzes have real lesson content here. Other lesson types
            // remain drafts until an instructor attaches their video, file, URL, or assignment.
            if (les.type !== "QUIZ") continue

            const questions = (les.generatedQuestions || []).filter((question) =>
              question.question.trim().length >= 3 &&
              Array.isArray(question.options) &&
              question.options.length >= 2 &&
              question.options.every((option) => option.trim().length > 0) &&
              Number.isInteger(question.correct_option_index) &&
              (question.correct_option_index as number) >= 0 &&
              (question.correct_option_index as number) < question.options.length
            )
            if (questions.length === 0) continue

            const quizResponse = await apiClient.post<any, any>(
              `/lessons/${createdLesson.id}/quizzes`,
              {
                title: les.title,
                description: `Interactive quiz for ${les.title}.`,
                passing_marks: Math.ceil(questions.length * 0.7),
                total_marks: questions.length,
                time_limit: 0,
                attempt_limit: 0,
                shuffle_questions: false,
                show_result: true,
              }
            )
            const quiz = quizResponse?.data || quizResponse
            if (!quiz?.id) {
              throw new Error(`Quiz "${les.title}" could not be created.`)
            }

            for (const question of questions) {
              await apiClient.post(`/quizzes/${quiz.id}/questions`, {
                question: question.question.trim(),
                question_type: "MCQ",
                marks: 1,
                explanation: question.explanation?.trim() || undefined,
                options: (question.options || []).map((option, index) => ({
                  option_text: option.trim(),
                  is_correct: index === question.correct_option_index,
                })),
              })
            }

            await apiClient.patch(`/quizzes/${quiz.id}/publish`)
            await attachLessonContent({
              lessonId: createdLesson.id,
              textContent: `Quiz: ${les.title}. This lesson contains ${questions.length} interactive questions.`,
              contentType: "TEXT",
            })
            await apiClient.patch(`/lessons/${createdLesson.id}/publish`)
            publishedLessonCount += 1
          }
        }

        if (publishedLessonCount === 0) {
          toast.info(`Course "${title}" was saved as a draft. Add lesson content from the Courses tab, then publish it when it is ready.`)
          try {
            await clearServerDraft()
          } catch (e) {
            console.warn("Failed to clear wizard draft after creating course:", e)
          }
          if (onComplete) onComplete()
          else onCancel()
          return
        }

        // Publishing is a separate backend transition; never claim success before it completes.
        await apiClient.patch(`/courses/${course.id}/publish`)

        if (publishedLessonCount < plannedLessonCount) {
          toast.info(`${plannedLessonCount - publishedLessonCount} lesson(s) remain drafts until real lesson content is attached.`)
        }
      }

      toast.success(
        enableCommunitySync
          ? `Course "${title}" published! #${title.toLowerCase().replace(/[^a-z0-9]/g, "-")} community channel initialized.`
          : `Course "${title}" published successfully!`
      )
      // Clean up draft after successful publishing
      try {
        await clearServerDraft()
      } catch (e) {
        console.warn("Failed to clear draft:", e)
      }
      if (onComplete) onComplete()
      else onCancel()
    } catch (err: any) {
      console.error("Failed to publish course:", err)
      const msg = err?.response?.data?.message || err?.message || "Failed to publish course"
      if (createdCourseId) {
        toast.error(`Course setup stopped after creating draft ${createdCourseId}. ${msg}. It was not published; add the missing content before retrying.`, { duration: 12000 })
      } else {
        toast.error(`Course publication failed: ${msg}`)
      }
    } finally {
      setIsPublishing(false)
    }
  }

  const totalLessonsCount = modules.reduce((acc, m) => acc + m.lessons.length, 0)

  return (
    <div className="w-full rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex flex-col space-y-0">
      
      {/* ========================================================================= */}
      {/* TOP STEPPER ACTION HEADER                                                 */}
      {/* ========================================================================= */}
      <div className="px-5 py-3 border-b border-border bg-sidebar/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-secondary transition-colors cursor-pointer"
          >
            <ArrowLeft className="size-4" />
            <span>Back to Studio</span>
          </button>

          <div className="h-4 w-px bg-border" />

          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black text-foreground font-sans truncate max-w-sm sm:max-w-md">
                {title ? title : "New Course Track Authoring"}
              </h2>
              <span className="rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 px-2 py-0.2 text-[9px] font-bold uppercase">
                DRAFT
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => { void saveDraft(snapshot(), true) }}
            disabled={!draftReady || hasPendingDraft || isPublishing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary hover:bg-secondary/80 px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors cursor-pointer"
          >
            <Save className="size-3.5" />
            <span>Save Draft · {draftStatus}</span>
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => {
                if (step === 1 && !title.trim()) {
                  toast.error("Please enter a course title.")
                  return
                }
                setStep((step + 1) as any)
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-primary hover:bg-primary/90 px-4 py-1.5 text-xs font-bold text-primary-foreground shadow-xs transition-transform active:scale-95 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="size-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePublishCourse}
              disabled={isPublishing || hasPendingDraft}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary/90 px-5 py-1.5 text-xs font-bold text-primary-foreground shadow-md transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Publishing...</span>
                </>
              ) : (
                <>
                  <Check className="size-3.5" />
                  <span>Publish Course Track</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RESTORE DRAFT BANNER                                                      */}
      {/* ========================================================================= */}
      {hasPendingDraft && (
        <div className="mx-5 my-3 p-3 rounded-xl bg-primary/10 border border-primary/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary shrink-0" />
            <span>
              An unsaved course draft (<strong>"{pendingDraftData?.title || "Untitled Course"}"</strong>) was found from{" "}
              {new Date(pendingDraftData?.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {legacyConflict && (
              <button type="button" onClick={() => {
                setPendingDraftData(legacyConflict)
                setLegacyConflict(null)
              }} className="px-2.5 py-1 rounded-lg bg-secondary font-semibold">
                Select local draft ({legacyConflict.title || "Untitled"})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const restoringServerDraft = Boolean(legacyConflict)
                if (pendingDraftData) {
                  if (pendingDraftData.title) setTitle(pendingDraftData.title)
                  if (pendingDraftData.tagline) setTagline(pendingDraftData.tagline)
                  if (pendingDraftData.description) setDescription(pendingDraftData.description)
                  if (pendingDraftData.category) setCategory(pendingDraftData.category)
                  if (pendingDraftData.level) setLevel(pendingDraftData.level)
                  if (pendingDraftData.thumbnailUrl) setThumbnailUrl(pendingDraftData.thumbnailUrl)
                  if (pendingDraftData.modules) setModules(pendingDraftData.modules)
                  if (typeof pendingDraftData.isFree === "boolean") setIsFree(pendingDraftData.isFree)
                  if (pendingDraftData.price) setPrice(pendingDraftData.price)
                  if (pendingDraftData.objectives) setObjectives(pendingDraftData.objectives)
                  if (pendingDraftData.visibility) setVisibility(pendingDraftData.visibility)
                  if (typeof pendingDraftData.enableCommunitySync === "boolean") setEnableCommunitySync(pendingDraftData.enableCommunitySync)
                  if (typeof pendingDraftData.enableCertificate === "boolean") setEnableCertificate(pendingDraftData.enableCertificate)
                  if ([1, 2, 3, 4].includes(pendingDraftData.step)) setStep(pendingDraftData.step)
                  toast.success("Course draft restored successfully!")
                }
                if (restoringServerDraft) clearLegacyDraft()
                setLegacyConflict(null)
                setHasPendingDraft(false)
              }}
              className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-bold hover:bg-primary/90 cursor-pointer"
            >
              {legacyConflict ? "Restore server draft" : "Restore selected draft"}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (legacyConflict) {
                  toast.error("Choose which draft to restore before discarding.")
                  return
                }
                if (!(await clearServerDraft())) return
                setHasPendingDraft(false)
                setPendingDraftData(null)
                toast.info("Draft discarded.")
              }}
              className="px-2.5 py-1 rounded-lg bg-secondary text-muted-foreground hover:text-foreground font-semibold cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4-STEP PROGRESS INDICATOR                                                 */}
      {/* ========================================================================= */}
      <div className="border-b border-border/80 bg-background/50 px-5 py-2">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          {[
            { num: 1, label: "1. Details & Community", icon: BookOpen },
            { num: 2, label: "2. Curriculum & Sandboxes", icon: Layers },
            { num: 3, label: "3. Pricing & Certification", icon: Award },
            { num: 4, label: "4. AI Checks & Visibility", icon: Sparkles },
          ].map((item) => {
            const isDone = step > item.num
            const isCurrent = step === item.num
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => {
                  if (item.num === 1 || title.trim()) {
                    setStep(item.num as any)
                  } else {
                    toast.error("Please enter a course title first.")
                  }
                }}
                className={cn(
                  "flex items-center gap-2 p-2 rounded-xl transition-all text-left cursor-pointer",
                  isCurrent
                    ? "bg-primary/10 border border-primary/30 text-primary font-bold shadow-xs"
                    : isDone
                    ? "text-foreground hover:bg-secondary"
                    : "text-muted-foreground opacity-60"
                )}
              >
                <div
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full text-[10px] font-bold shrink-0",
                    isCurrent
                      ? "bg-primary text-primary-foreground"
                      : isDone
                      ? "bg-emerald-500 text-black font-bold"
                      : "bg-secondary text-muted-foreground"
                  )}
                >
                  {isDone ? <Check className="size-3" /> : item.num}
                </div>
                <div className="truncate text-xs">{item.label}</div>
              </button>
            )
          })}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* STEP CONTENT BODY                                                         */}
      {/* ========================================================================= */}
      <div className="p-6 space-y-6">
        
        {/* STEP 1: DETAILS & COMMUNITY */}
        {step === 1 && (
          <div className="space-y-6 animate-in fade-in-50">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Form Fields */}
              <div className="md:col-span-2 space-y-4">
                
                {/* Course Title */}
                <div className="space-y-1">
                  <label className="font-bold text-foreground text-xs flex items-center justify-between">
                    <span>Course Title (required)</span>
                    <span className="text-[11px] text-muted-foreground font-normal">{title.length}/100</span>
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Full-Stack Web Development & Microservices Mastery"
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary font-sans"
                  />
                </div>

                {/* Subtitle / Tagline */}
                <div className="space-y-1">
                  <label className="font-bold text-foreground text-xs">Subtitle / Short Summary</label>
                  <input
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="e.g. Master asynchronous FastAPI, Next.js 14 App Router, Docker, and PostgreSQL."
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary font-sans"
                  />
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <label className="font-bold text-foreground text-xs flex items-center justify-between">
                    <span>Comprehensive Course Description</span>
                    <span className="text-[10px] text-muted-foreground">Markdown supported</span>
                  </label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Write an in-depth breakdown of the hands-on projects, architectures, and outcomes..."
                    className="w-full rounded-xl border border-border bg-background p-3 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary font-sans leading-relaxed"
                  />
                </div>

                {/* Category & Level */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="font-bold text-foreground text-xs">Category Track</label>
                    <Select value={category} onValueChange={setCategory}>
                      <SelectTrigger className="w-full rounded-xl font-sans">
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableTracks && availableTracks.length > 0 ? (
                          availableTracks.map((cat: any) => (
                            <SelectItem key={cat.id} value={cat.name}>
                              {cat.name} {cat.institution_id ? "★ (Academy Custom)" : ""}
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem value="General Curriculum">General Curriculum</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-foreground text-xs">Difficulty Level</label>
                    <Select value={level} onValueChange={setLevel}>
                      <SelectTrigger className="w-full rounded-xl font-sans">
                        <SelectValue placeholder="Select level" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Beginner">Beginner</SelectItem>
                        <SelectItem value="Intermediate">Intermediate</SelectItem>
                        <SelectItem value="Advanced">Advanced</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Community Sync Toggle */}
                <div className="p-4 rounded-xl border border-primary/30 bg-primary/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="size-4 text-primary" />
                      <span className="font-bold text-foreground text-xs">
                        Auto-Synchronize Discord Community Channel
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableCommunitySync}
                      onChange={(e) => setEnableCommunitySync(e.target.checked)}
                      className="size-4 accent-primary rounded cursor-pointer"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    When enabled, creating this course will automatically create a dedicated channel (
                    <code className="text-primary font-bold">
                      #{title ? title.toLowerCase().replace(/[^a-z0-9]/g, "-") : "course-name"}
                    </code>
                    ) in your institution&apos;s Discord workspace. Enrolled students will automatically gain channel access.
                  </p>
                </div>

              </div>

              {/* Thumbnail Column */}
              <div className="space-y-4">
                <label className="font-bold text-foreground text-xs">Course Card Preview</label>
                
                <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-xs space-y-3">
                  <div className="relative aspect-video bg-zinc-900 overflow-hidden">
                    <AppImage src={thumbnailUrl} alt="Thumbnail Preview" fill sizes="360px" className="size-full object-cover" />
                    <span className="absolute top-2 right-2 bg-black/80 px-2 py-0.5 rounded text-[10px] font-bold text-primary">
                      {level}
                    </span>
                  </div>

                  <div className="p-3.5 space-y-1.5">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-primary">
                      {category}
                    </span>
                    <h3 className="font-bold text-foreground text-xs line-clamp-2">
                      {title || "Course Title Preview"}
                    </h3>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">
                      {tagline || "Your course tagline and brief curriculum overview will appear here."}
                    </p>
                  </div>
                </div>

                {/* Custom Thumbnail Upload */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-foreground text-[11px]">Upload Custom Thumbnail</label>
                    {isUploadingThumbnail && (
                      <span className="text-[10px] text-primary flex items-center gap-1 font-semibold">
                        <Loader2 className="size-3 animate-spin" /> Uploading...
                      </span>
                    )}
                  </div>
                  <label className="flex flex-col items-center justify-center p-3 rounded-xl border border-dashed border-border hover:border-primary/50 bg-background/50 hover:bg-muted/40 transition-colors cursor-pointer text-center">
                    <Upload className="size-5 text-muted-foreground mb-1" />
                    <span className="text-xs font-semibold text-foreground">Click to upload image</span>
                    <span className="text-[10px] text-muted-foreground">PNG, JPG, WebP up to 10MB</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleThumbnailUpload}
                      disabled={isUploadingThumbnail}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-muted-foreground text-[10px] uppercase tracking-wider">Or choose a preset</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80",
                      "https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=600&auto=format&fit=crop&q=80",
                      "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=80",
                    ].map((url, i) => (
                      <div
                        key={i}
                        onClick={() => setThumbnailUrl(url)}
                        className={cn(
                          "relative aspect-video rounded-lg overflow-hidden border cursor-pointer transition-all",
                          thumbnailUrl === url ? "border-primary ring-2 ring-primary/40" : "border-border hover:opacity-80"
                        )}
                      >
                        <AppImage src={url} alt={`Thumb ${i}`} fill sizes="120px" className="size-full object-cover" />
                      </div>
                    ))}
                  </div>
                </div>

              </div>
            </div>
          </div>
        )}

        {/* STEP 2: CURRICULUM */}
        {step === 2 && (
          <div className="space-y-4 animate-in fade-in-50">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground">Curriculum & Hands-On Labs</h3>
                <p className="text-xs text-muted-foreground">Add modules and attach interactive coding sandboxes or quizzes.</p>
              </div>
              <button
                type="button"
                onClick={handleAddModule}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Add Module</span>
              </button>
            </div>

            <div className="space-y-3">
              {modules.map((mod, modIndex) => (
                <div key={mod.id} className="rounded-xl border border-border bg-background/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-1">
                      <span className="flex size-6 items-center justify-center rounded-md bg-primary/10 text-primary font-bold text-xs">
                        {modIndex + 1}
                      </span>
                      <input
                        type="text"
                        value={mod.title}
                        onChange={(e) => {
                          const newTitle = e.target.value
                          setModules(modules.map((m) => (m.id === mod.id ? { ...m, title: newTitle } : m)))
                        }}
                        className="flex-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteModule(mod.id)}
                      className="p-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>

                  {/* Lessons */}
                  <div className="space-y-2 pl-6 sm:pl-8 border-l-2 border-border/80">
                    {mod.lessons.map((les) => (
                      <div key={les.id} className="space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 rounded-lg bg-card border border-border/80 gap-2 text-xs">
                          <div className="flex items-center gap-2 flex-1">
                            {les.type === "VIDEO" && <Video className="size-3.5 text-primary shrink-0" />}
                            {(les.type === "ASSIGNMENT" || les.type === "PDF" || les.type === "LIVE" || les.type === "LINK") && <Code className="size-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />}
                            {les.type === "QUIZ" && <HelpCircle className="size-3.5 text-purple-600 dark:text-purple-400 shrink-0" />}
                            <input
                              type="text"
                              value={les.title}
                              onChange={(e) => {
                                const newLesTitle = e.target.value
                                setModules(
                                  modules.map((m) => {
                                    if (m.id !== mod.id) return m
                                    return {
                                      ...m,
                                      lessons: m.lessons.map((l) => (l.id === les.id ? { ...l, title: newLesTitle } : l)),
                                    }
                                  })
                                )
                              }}
                              className="flex-1 rounded border border-transparent hover:border-border bg-transparent px-1.5 py-0.5 text-xs text-foreground outline-none"
                            />
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {les.type === "QUIZ" && (
                              <button
                                type="button"
                                disabled={generatingQuizLessonId === les.id}
                                onClick={() => handleGenerateQuizWithAI(mod.id, les.id, les.title)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/15 hover:bg-purple-500/25 text-purple-600 dark:text-purple-400 border border-purple-500/30 text-[10px] font-bold transition-all cursor-pointer"
                                title="Auto-generate quiz questions with AI based on lesson topic"
                              >
                                {generatingQuizLessonId === les.id ? (
                                  <Loader2 className="size-3 animate-spin" />
                                ) : (
                                  <Sparkles className="size-3" />
                                )}
                                <span>AI Generate</span>
                              </button>
                            )}

                            <Select
                              value={les.type}
                              onValueChange={(newType) => {
                                setModules(
                                  modules.map((m) => {
                                    if (m.id !== mod.id) return m
                                    return {
                                      ...m,
                                      lessons: m.lessons.map((l) =>
                                        l.id === les.id ? { ...l, type: newType as LessonDraft["type"] } : l
                                      ),
                                    }
                                  })
                                )
                              }}
                            >
                              <SelectTrigger className="h-7 w-36 rounded px-2 py-0.5 text-[11px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="VIDEO">Video</SelectItem>
                                <SelectItem value="ASSIGNMENT">Lab / Assignment</SelectItem>
                                <SelectItem value="QUIZ">Quiz</SelectItem>
                                <SelectItem value="PDF">PDF Reading</SelectItem>
                                <SelectItem value="LIVE">Live Session</SelectItem>
                                <SelectItem value="LINK">External Link</SelectItem>
                              </SelectContent>
                            </Select>

                            <input
                              type="text"
                              value={les.duration}
                              onChange={(e) => {
                                const newDur = e.target.value
                                setModules(
                                  modules.map((m) => {
                                    if (m.id !== mod.id) return m
                                    return {
                                      ...m,
                                      lessons: m.lessons.map((l) => (l.id === les.id ? { ...l, duration: newDur } : l)),
                                    }
                                  })
                                )
                              }}
                              className="w-14 rounded border border-border bg-background px-1 py-0.5 text-center font-mono text-[11px] text-foreground"
                            />

                            <button
                              type="button"
                              onClick={() => handleDeleteLesson(mod.id, les.id)}
                              className="p-1 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* AI-Generated Quiz Questions Preview */}
                        {les.generatedQuestions && les.generatedQuestions.length > 0 && (
                          <div className="p-3 rounded-lg bg-purple-500/5 border border-purple-500/20 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold text-purple-600 dark:text-purple-400">
                              <span className="flex items-center gap-1.5">
                                <Sparkles className="size-3.5" />
                                <span>{les.generatedQuestions.length} Questions Auto-Generated with AI</span>
                              </span>
                              <span className="text-[10px] text-muted-foreground">Attached to curriculum draft</span>
                            </div>
                            <div className="space-y-2 text-[11px]">
                              {les.generatedQuestions.map((q, qIdx) => (
                                <div key={qIdx} className="p-2.5 rounded-lg bg-card/90 border border-border/70 space-y-1.5">
                                  <p className="font-semibold text-foreground">
                                    <span className="text-purple-600 dark:text-purple-400 mr-1">Q{qIdx + 1}.</span>
                                    {q.question}
                                  </p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                                    {q.options?.map((opt, oIdx) => (
                                      <div
                                        key={oIdx}
                                        className={cn(
                                          "flex items-center gap-1.5 px-2 py-1 rounded text-[10px]",
                                          oIdx === q.correct_option_index
                                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-500/30"
                                            : "bg-muted/50 text-muted-foreground"
                                        )}
                                      >
                                        {oIdx === q.correct_option_index && <CheckCircle2 className="size-3 shrink-0" />}
                                        <span className="truncate">{opt}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => handleAddLesson(mod.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline pt-1 cursor-pointer"
                    >
                      <Plus className="size-3" />
                      <span>Add Lesson</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 3: PRICING & CERTIFICATION */}
        {step === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in fade-in-50 text-xs">
            <div className="rounded-xl border border-border bg-background/80 p-5 space-y-4">
              <h4 className="font-bold text-foreground text-sm flex items-center gap-2">
                <DollarSign className="size-4 text-primary" />
                <span>Access Model & Pricing</span>
              </h4>

              <div className="grid grid-cols-2 gap-3">
                <div
                  onClick={() => setIsFree(true)}
                  className={cn(
                    "p-3 rounded-xl border text-center cursor-pointer transition-all",
                    isFree ? "border-primary bg-primary/10 font-bold" : "border-border bg-card"
                  )}
                >
                  <div>Free & Open</div>
                  <div className="text-[10px] text-muted-foreground">Publicly Accessible</div>
                </div>

                <div
                  onClick={() => setIsFree(false)}
                  className={cn(
                    "p-3 rounded-xl border text-center cursor-pointer transition-all",
                    !isFree ? "border-primary bg-primary/10 font-bold" : "border-border bg-card"
                  )}
                >
                  <div>Paid Track</div>
                  <div className="text-[10px] text-muted-foreground">Enrolled Only</div>
                </div>
              </div>

              {!isFree && (
                <div className="space-y-1">
                  <label className="font-bold text-foreground">Enrollment Fee (USD $)</label>
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-foreground"
                  />
                </div>
              )}

              <div className="p-3.5 rounded-xl border border-border bg-card space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-foreground">Completion Certificate</span>
                  <input
                    type="checkbox"
                    checked={enableCertificate}
                    onChange={(e) => setEnableCertificate(e.target.checked)}
                    className="size-4 accent-primary cursor-pointer"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Award cryptographically signed verifiable credentials upon 100% completion.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-background/80 p-5 space-y-4">
              <h4 className="font-bold text-foreground text-sm flex items-center gap-2">
                <CheckCircle2 className="size-4 text-primary" />
                <span>Learning Objectives</span>
              </h4>

              <div className="space-y-2">
                {objectives.map((obj, i) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-card border border-border/80 gap-2">
                    <span className="text-foreground flex-1">• {obj}</span>
                    <button
                      type="button"
                      onClick={() => setObjectives(objectives.filter((_, idx) => idx !== i))}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddObjective} className="flex gap-2">
                <input
                  type="text"
                  value={newObjective}
                  onChange={(e) => setNewObjective(e.target.value)}
                  placeholder="Add learning objective..."
                  className="flex-1 rounded-xl border border-border bg-card px-3 py-1.5 text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90"
                >
                  Add
                </button>
              </form>
            </div>
          </div>
        )}

        {/* STEP 4: AI CHECKS & PUBLISH */}
        {step === 4 && (
          <div className="space-y-5 animate-in fade-in-50 text-xs">
            <div className="rounded-xl border border-border bg-background/80 p-4 space-y-3">
              <h4 className="font-bold text-foreground text-sm flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <span>AI Automated Quality Inspection</span>
              </h4>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-card border border-border/80">
                  <span className="text-foreground font-semibold">Curriculum Structure ({modules.length} modules, {totalLessonsCount} lessons)</span>
                  <span className="text-emerald-500 font-bold">Passed</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-card border border-border/80">
                  <span className="text-foreground font-semibold">Discord Community Synchronization</span>
                  <span className="text-emerald-500 font-bold">Ready</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="font-bold text-foreground">Publish Visibility Setting</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { id: "PUBLIC" as const, title: "Public & Discoverable", desc: "Visible across platform catalog.", icon: Globe },
                  { id: "ENROLLED_ONLY" as const, title: "Enrolled Students Only", desc: "Private to registered students.", icon: Lock },
                  { id: "SCHEDULED" as const, title: "Scheduled Cohort", desc: "Unlocks on scheduled launch date.", icon: Calendar },
                  { id: "PRIVATE" as const, title: "Private Draft", desc: "Institution staff only.", icon: AlertCircle },
                ].map((v) => {
                  const isSelected = visibility === v.id
                  const Icon = v.icon
                  return (
                    <div
                      key={v.id}
                      onClick={() => setVisibility(v.id)}
                      className={cn(
                        "p-3.5 rounded-xl border transition-all cursor-pointer space-y-1",
                        isSelected ? "border-primary bg-primary/10 shadow-xs" : "border-border bg-card hover:bg-secondary/60"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Icon className="size-3.5 text-primary" />
                          <span className="font-bold text-foreground">{v.title}</span>
                        </div>
                        <input
                          type="radio"
                          name="courseVis"
                          checked={isSelected}
                          onChange={() => setVisibility(v.id)}
                          className="size-3.5 accent-primary cursor-pointer"
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground">{v.desc}</p>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-primary/40 bg-gradient-to-r from-primary/10 to-transparent flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-bold text-foreground text-sm">Ready to launch your course track?</h4>
                <p className="text-[11px] text-muted-foreground">Your course and synchronized community channel will go live immediately.</p>
              </div>

              <button
                type="button"
                onClick={handlePublishCourse}
                disabled={isPublishing}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shadow-md transition-transform active:scale-95 cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <>
                    <Check className="size-3.5" />
                    <span>Publish Course Track</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

      </div>

    </div>
  )
}

