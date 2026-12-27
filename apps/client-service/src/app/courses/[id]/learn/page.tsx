"use client"

import React, { useState, useMemo, useEffect, useRef } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { AppSidebar } from "@/components/app-sidebar"
import { AppTopBar } from "@/components/layout/app-top-bar"
const AITutorDrawer = dynamic(
  () => import("@/components/classroom/ai-tutor-drawer").then((m) => m.AITutorDrawer),
  { ssr: false }
)
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import {
  ArrowLeft,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  CheckCircle2,
  PictureInPicture2,
  Settings,
  Clock,
  MessageSquare,
  FileText,
  HelpCircle,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Send,
  ThumbsUp,
  Code,
  Radio,
  Bookmark,
  Award,
  XCircle,
  RefreshCw,
  Loader2,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useAuth } from "@/hooks/useAuth"
import { useCourseStructure, useCourseDetail, useCurriculumMutations } from "@/hooks/useCourses"
import { apiClient } from "@/lib/api"

interface Lesson {
  id: string
  title: string
  duration: string
  readTime: string
  completed: boolean
  description?: string
  transcript?: string
  videoUrl?: string
  contentType?: string
}

interface Module {
  id: string
  title: string
  lessons: Lesson[]
}


export default function CourseLearningWorkspacePage() {
  const params = useParams()
  const courseId = (params?.id as string) || "default"
  const router = useRouter()
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth()

  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.replace(`/login?redirect=${encodeURIComponent(`/courses/${courseId}/learn`)}`)
    }
  }, [isAuthLoading, isAuthenticated, router, courseId])

  const { data: structureData, isLoading: structureLoading, isError: structureError, refetch: refetchStructure } = useCourseStructure(courseId)
  const { data: courseDetail } = useCourseDetail(courseId)
  const { updateProgress, completeLesson } = useCurriculumMutations()
  const [completedLessons, setCompletedLessons] = useState<Record<string, boolean>>({})
  const [completedCount, setCompletedCount] = useState(0)
  const [completing, setCompleting] = useState(false)

  useEffect(() => {
    let cancelled = false
    setCompletedLessons({})
    setCompletedCount(0)
    apiClient.get<any, any>(`/courses/${courseId}/progress`).then((res) => {
      if (!cancelled) {
        setCompletedCount(res.data?.completed_lessons || 0)
        const ids: string[] = res.data?.completed_lesson_ids || []
        setCompletedLessons(Object.fromEntries(ids.map((id) => [id, true])))
      }
    }).catch(() => {})
    return () => { cancelled = true }
  }, [courseId])

  useEffect(() => {
    localStorage.removeItem("learniox_active_institution_id")
  }, [courseId])

  useEffect(() => {
    if (courseDetail?.institution_id) {
      localStorage.setItem("learniox_active_institution_id", courseDetail.institution_id)
    }
  }, [courseDetail?.institution_id])

  const modules: Module[] = useMemo(() => {
    if (structureData?.modules && structureData.modules.length > 0) {
      return structureData.modules.map((mod) => ({
        id: mod.id,
        title: mod.title.toUpperCase(),
        lessons: mod.lessons.map((l) => {
          const mins = Math.floor((l.duration || 0) / 60)
          const secs = (l.duration || 0) % 60
          const fileId = l.content?.file_id
          const videoUrl = fileId
            ? `/api/v1/storage/files/${fileId}/preview`
            : l.content?.file_url || l.content?.external_url
          return {
            id: l.id,
            title: l.title,
            duration: `${mins}:${secs < 10 ? "0" : ""}${secs}`,
            readTime: `${Math.max(1, Math.round(mins / 3))} min read`,
            completed: completedLessons[l.id] === true,
            description: l.description,
            transcript: l.content?.text_content || undefined,
            videoUrl: videoUrl || undefined,
            contentType: l.lesson_type,
            liveHref: l.content?.external_url?.includes("/live/")
              ? l.content.external_url
              : null,
          }
        }),
      }))
    }
    return []
  }, [structureData, completedLessons])

  // Active Lesson State
  const [activeLessonId, setActiveLessonId] = useState<string>("")
  useEffect(() => {
    if (!activeLessonId || activeLessonId === "empty") return
    let cancelled = false
    apiClient.get<any, any>(`/lessons/${activeLessonId}/progress`).then((res) => {
      if (!cancelled && res.data?.status === "COMPLETED") setCompletedLessons((prev) => ({ ...prev, [activeLessonId]: true }))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [activeLessonId])
  const [activeTab, setActiveTab] = useState<"live" | "transcript" | "qa" | "notes" | "discussions" | "resources">("live")

  // Update activeLessonId when modules change
  useEffect(() => {
    if (modules.length > 0 && modules[0].lessons.length > 0) {
      const allL = modules.flatMap((m) => m.lessons)
      if (!allL.some((l) => l.id === activeLessonId)) {
        setActiveLessonId(allL[0].id)
      }
    }
  }, [modules, activeLessonId])

  // Video Player Controls State & User Personalization
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [playbackSpeed, setPlaybackSpeed] = useState("1x")
  const [videoQuality, setVideoQuality] = useState("Auto (1080p)")
  const [contentFontSize, setContentFontSize] = useState<number>(14)
  const [isTutorOpen, setIsTutorOpen] = useState(false)
  const [savedPosition, setSavedPosition] = useState<number>(0)
  const [currentPlaybackTime, setCurrentPlaybackTime] = useState<number>(0)
  const [transcriptSearch, setTranscriptSearch] = useState<string>("")
  const videoRef = useRef<HTMLVideoElement>(null)
  const videoContainerRef = useRef<HTMLDivElement>(null)

  // Hydrate personalized playback and reader settings from localStorage
  useEffect(() => {
    try {
      const savedSpeed = localStorage.getItem("learniox_player_speed")
      if (savedSpeed) setPlaybackSpeed(savedSpeed)
      const savedQuality = localStorage.getItem("learniox_player_quality")
      if (savedQuality) setVideoQuality(savedQuality)
      const userSettings = localStorage.getItem("learniox_user_settings")
      if (userSettings) {
        const parsed = JSON.parse(userSettings)
        if (parsed["editor.fontSize"]) {
          setContentFontSize(Number(parsed["editor.fontSize"]) || 14)
        }
      }
    } catch {}
  }, [])

  const QUALITIES = ["Auto (1080p)", "1080p HD", "720p HD", "480p SD"]

  const handleCycleQuality = () => {
    const nextIdx = (QUALITIES.indexOf(videoQuality) + 1) % QUALITIES.length
    const nextQ = QUALITIES[nextIdx]
    setVideoQuality(nextQ)
    try {
      localStorage.setItem("learniox_player_quality", nextQ)
    } catch {}
    toast.info(`Switched video resolution to ${nextQ} (Adaptive HLS)`)
  }

  const handleCycleSpeed = () => {
    const speeds = ["1x", "1.25x", "1.5x", "2x"]
    const nextIdx = (speeds.indexOf(playbackSpeed) + 1) % speeds.length
    const nextS = speeds[nextIdx]
    setPlaybackSpeed(nextS)
    try {
      localStorage.setItem("learniox_player_speed", nextS)
    } catch {}
    toast.info(`Playback speed set to ${nextS}`)
  }

  const handleToggleFullscreen = () => {
    if (!videoContainerRef.current) return
    if (!document.fullscreenElement) {
      videoContainerRef.current.requestFullscreen?.().catch(() => {})
      toast.info("Entered fullscreen mode")
    } else {
      document.exitFullscreen?.().catch(() => {})
      toast.info("Exited fullscreen mode")
    }
  }

  const handleTogglePiP = () => {
    if (videoRef.current) {
      if (document.pictureInPictureElement) {
        document.exitPictureInPicture?.().catch(() => {})
      } else if (videoRef.current.requestPictureInPicture) {
        videoRef.current.requestPictureInPicture().catch(() => {})
        toast.info("Picture-in-Picture active")
      }
    }
  }

  // Synchronize playback rate and mute state to video element
  useEffect(() => {
    if (videoRef.current) {
      const rate = parseFloat(playbackSpeed.replace("x", "")) || 1
      videoRef.current.playbackRate = rate
      videoRef.current.muted = isMuted
    }
  }, [playbackSpeed, isMuted])

  // Fetch saved video progress and resume playback
  useEffect(() => {
    if (!activeLessonId || activeLessonId === "empty") return
    let cancelled = false
    setSavedPosition(0)
    setCurrentPlaybackTime(0)
    setIsPlaying(false)
    apiClient
      .get(`/lessons/${activeLessonId}/progress`)
      .then((res: any) => {
        if (cancelled) return
        const lastPos = res?.data?.last_position || 0
        if (lastPos > 0) {
          setSavedPosition(lastPos)
          if (videoRef.current) {
            videoRef.current.currentTime = lastPos
          }
          const mins = Math.floor(lastPos / 60)
          const secs = String(Math.floor(lastPos % 60)).padStart(2, "0")
          toast.info(`Resumed lecture playback at ${mins}:${secs}`)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [activeLessonId])

  const [notesList, setNotesList] = useState<{ id: string; time: string; text: string }[]>([
  ])
  const [newNote, setNewNote] = useState("")

  // Load and persist timestamped study notes per course and lesson
  useEffect(() => {
    let cancelled = false
    setNotesList([])
    if (!activeLessonId || activeLessonId === "empty") return
    if (!activeLessonId.startsWith("l-")) {
      apiClient
        .get(`/lessons/${activeLessonId}/bookmarks`)
        .then((res: any) => {
          if (!cancelled && res?.data && res.data.length > 0) {
            setNotesList(
              res.data.map((b: any) => {
                const bSecs = b.timestamp_seconds || 0
                const mins = Math.floor(bSecs / 60)
                const secs = String(bSecs % 60).padStart(2, "0")
                return {
                  id: b.id,
                  time: `${mins}:${secs}`,
                  text: b.note || "Bookmark",
                }
              })
            )
            return
          }
        })
        .catch(() => {})
    }
    const saved = localStorage.getItem(`learniox_notes_${courseId}_${activeLessonId}`)
    if (saved) {
      try {
        setNotesList(JSON.parse(saved))
      } catch {}
    }
    return () => { cancelled = true }
  }, [courseId, activeLessonId])

  const [questionsList, setQuestionsList] = useState<
    { id: string; author: string; question: string; votes: number; answers: number; time: string }[]
  >([
  ])
  const [newQuestion, setNewQuestion] = useState("")

  // Real backend discussions fetching
  useEffect(() => {
    let cancelled = false
    setQuestionsList([])
    if (!activeLessonId || activeLessonId === "empty") return
    apiClient
      .get(`/discussions/lessons/${activeLessonId}`)
      .then((res: any) => {
        if (!cancelled && res?.data?.items && res.data.items.length > 0) {
          setQuestionsList(
            res.data.items.map((item: any) => ({
              id: item.id,
              author: item.user_name || "Student",
              question: item.content,
              votes: item.upvotes || 0,
              answers: item.replies?.length || 0,
              time: new Date(item.created_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
            }))
          )
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [activeLessonId])

  // Interactive Quiz State
  const [activeQuiz, setActiveQuiz] = useState<any | null>(null)
  const [quizQuestions, setQuizQuestions] = useState<any[]>([])
  const [userQuizAnswers, setUserQuizAnswers] = useState<Record<string, string>>({})
  const [isSubmittingQuiz, setIsSubmittingQuiz] = useState<boolean>(false)
  const [quizResult, setQuizResult] = useState<{
    score: number
    total_marks: number
    percentage: number
    passed: boolean
  } | null>(null)

  // Fetch Quiz when lesson is of type QUIZ
  const [attempt, setAttempt] = useState<string | null>(null)
  const currentQuiz = useRef<string | null>(null)
  useEffect(() => {
    let cancelled = false
    currentQuiz.current = null
    setActiveQuiz(null)
    setQuizQuestions([])
    setQuizResult(null)
    setAttempt(null)
    setUserQuizAnswers({})
    if (!activeLessonId || activeLessonId === "empty") return
    async function loadQuiz() {
      const res: any = await apiClient.get(`/lessons/${activeLessonId}/quizzes`)
      const quiz = res.data?.find((item: any) => item.status === "PUBLISHED")
      if (!quiz || cancelled) return
      const questions: any = await apiClient.get(`/quizzes/${quiz.id}/questions`)
      if (cancelled) return
      currentQuiz.current = quiz.id
      setActiveQuiz(quiz)
      setQuizQuestions(questions.data || [])
    }
    loadQuiz().catch(() => {
      if (!cancelled) setActiveQuiz(null)
    })
    return () => { cancelled = true }
  }, [activeLessonId])

  async function startQuiz() {
    if (!activeQuiz || isSubmittingQuiz) return
    setIsSubmittingQuiz(true)
    try {
      const res: any = await apiClient.post(`/quizzes/${activeQuiz.id}/start`, {})
      if (currentQuiz.current !== activeQuiz.id) return
      if (!res.data?.attempt_id || res.data.quiz_id !== activeQuiz.id) throw new Error()
      setAttempt(res.data.attempt_id)
    } catch {
      toast.error("Unable to start the quiz. Check your remaining attempts.")
    } finally {
      setIsSubmittingQuiz(false)
    }
  }

  // 15-second heartbeat to record progress when playing
  useEffect(() => {
    if (!isPlaying || !activeLessonId || activeLessonId === "empty") return
    const timer = setInterval(() => {
      const currentPos = videoRef.current ? Math.floor(videoRef.current.currentTime) : 15
      updateProgress({
        lessonId: activeLessonId,
        watchTime: 15,
        lastPosition: currentPos,
      }).catch(() => {})
    }, 15000)
    return () => clearInterval(timer)
  }, [isPlaying, activeLessonId, updateProgress])

  const handleCompleteActiveLesson = async () => {
    if (!activeLessonId || activeLessonId === "empty" || completing || completedLessons[activeLessonId]) return
    const lessonId = activeLessonId
    setCompleting(true)
    try {
      await completeLesson(lessonId)
      setCompletedLessons((prev) => ({ ...prev, [lessonId]: true }))
      const progress = await apiClient.get<any, any>(`/courses/${courseId}/progress`).catch(() => null)
      if (progress) setCompletedCount(progress.data?.completed_lessons || 0)
      toast.success("Lesson marked as complete! Your progress has been updated.")
    } catch (err: any) {
      console.error("Failed to complete lesson:", err)
      toast.error("Could not save lesson completion. Please try again.")
    } finally {
      setCompleting(false)
    }
  }

  // Flattened lesson list for easy previous/next navigation
  const allLessons = useMemo(() => {
    return modules.flatMap((mod) => mod.lessons)
  }, [modules])

  const currentLessonIndex = allLessons.findIndex((l) => l.id === activeLessonId)
  const currentLesson = allLessons[currentLessonIndex] || allLessons[0] || {
    id: "empty",
    title: "No Lessons Available",
    duration: "00:00",
    readTime: "0 min",
    completed: false,
    description: "This course does not contain published lessons yet.",
  }

  const tutorMaterials = useMemo(() => {
    const lessons = structureData?.modules.flatMap((module) => module.lessons) || []
    return [...lessons]
      .sort((a, b) => Number(b.id === activeLessonId) - Number(a.id === activeLessonId))
      .map((lesson) => ({
        id: lesson.id,
        title: lesson.title.slice(0, 255),
        text: [lesson.description, lesson.content?.text_content].filter(Boolean).join("\n").slice(0, 200000),
      }))
      .filter((material) => material.text.trim().length > 0)
      .slice(0, 100)
  }, [structureData, activeLessonId])

  // Whisper / AI Synchronized Transcript Cues
  const transcriptCues = useMemo(() => {
    const raw = currentLesson.transcript || ""
    if (!raw) {
      return []
    }

    const lines = raw.split("\n").filter((l) => l.trim().length > 0)
    const parsed: { id: string; start: number; end: number; time: string; text: string }[] = []

    lines.forEach((line, idx) => {
      const match = line.match(/\[(\d{1,2}):(\d{2})\]\s*(.*)/)
      if (match) {
        const mins = parseInt(match[1], 10)
        const secs = parseInt(match[2], 10)
        const total = mins * 60 + secs
        parsed.push({
          id: `cue-${idx}`,
          start: total,
          end: total + 30,
          time: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
          text: match[3],
        })
      } else {
        parsed.push({
          id: `cue-${idx}`,
          start: -1,
          end: -1,
          time: "",
          text: line.trim(),
        })
      }
    })

    return parsed
  }, [currentLesson.transcript])

  const filteredCues = useMemo(() => {
    if (!transcriptSearch.trim()) return transcriptCues
    return transcriptCues.filter((c) =>
      c.text.toLowerCase().includes(transcriptSearch.toLowerCase())
    )
  }, [transcriptCues, transcriptSearch])

  const handleSeekToTranscript = (seconds: number, timeStr: string) => {
    if (videoRef.current) {
      videoRef.current.currentTime = seconds
      videoRef.current.play?.()
      setIsPlaying(true)
      toast.info(`Jumped lecture playback to ${timeStr}`)
    }
  }

  const totalCount = allLessons.length

  // Navigation handlers
  const handleNextLesson = () => {
    if (currentLessonIndex < allLessons.length - 1) {
      setActiveLessonId(allLessons[currentLessonIndex + 1].id)
      setIsPlaying(false)
      toast.info(`Opened: ${allLessons[currentLessonIndex + 1].title.slice(0, 45)}...`)
    }
  }

  const handlePrevLesson = () => {
    if (currentLessonIndex > 0) {
      setActiveLessonId(allLessons[currentLessonIndex - 1].id)
      setIsPlaying(false)
      toast.info(`Opened: ${allLessons[currentLessonIndex - 1].title.slice(0, 45)}...`)
    }
  }

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newNote.trim()) return
    const currentSecs = videoRef.current ? Math.floor(videoRef.current.currentTime) : currentPlaybackTime || 0
    const mins = Math.floor(currentSecs / 60)
    const secs = String(currentSecs % 60).padStart(2, "0")
    const formattedTime = `${mins}:${secs}`
    const noteText = newNote.trim()

    if (activeLessonId && activeLessonId !== "empty" && !activeLessonId.startsWith("l-")) {
      try {
        await apiClient.post(`/lessons/${activeLessonId}/bookmarks`, {
          timestamp_seconds: currentSecs,
          note: noteText,
        })
      } catch {
        // Fallback to local
      }
    }

    const updatedNotes = [
      ...notesList,
      {
        id: `n-${Date.now()}`,
        time: formattedTime,
        text: noteText,
      },
    ]
    setNotesList(updatedNotes)
    if (activeLessonId) {
      localStorage.setItem(`learniox_notes_${courseId}_${activeLessonId}`, JSON.stringify(updatedNotes))
    }
    setNewNote("")
    toast.success(`Study note saved at ${formattedTime}`)
  }

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newQuestion.trim()) return
    const content = newQuestion.trim()
    setNewQuestion("")

    try {
      if (activeLessonId && activeLessonId !== "empty") {
        const res: any = await apiClient.post("/discussions", {
          lesson_id: activeLessonId,
          course_id: courseId,
          content: content,
        })
        const newItem = res?.data
        setQuestionsList((prev) => [
          {
            id: newItem?.id || `q-${Date.now()}`,
            author: newItem?.user_name || "You",
            question: content,
            votes: 0,
            answers: 0,
            time: "Just now",
          },
          ...prev,
        ])
        toast.success("Question posted to Q&A discussion board")
        return
      }
    } catch {
      setNewQuestion(content)
      toast.error("Question could not be posted.")
      return
    }
    setNewQuestion(content)
    toast.error("Select a lesson to post a question.")
  }

  const handleUpvoteQuestion = async (qId: string) => {
    try {
      await apiClient.post(`/discussions/${qId}/upvote`)
      setQuestionsList((prev) =>
        prev.map((q) => (q.id === qId ? { ...q, votes: q.votes + 1 } : q))
      )
      toast.success("Upvoted question")
    } catch {
      toast.error("Your vote could not be saved.")
    }
  }

  const handleSubmitQuiz = async () => {
    if (!activeQuiz || !attempt || isSubmittingQuiz) return

    const answersPayload = Object.entries(userQuizAnswers).map(([qId, optId]) => ({
      question_id: qId,
      option_id: optId,
    }))

    if (answersPayload.length === 0) {
      toast.error("Please select an answer before submitting.")
      return
    }

    setIsSubmittingQuiz(true)
    try {
      const res: any = await apiClient.post(`/quizzes/${activeQuiz.id}/submit`, {
        answers: answersPayload,
      })
      const resultData = res?.data
      if (currentQuiz.current !== activeQuiz.id) return
      if (resultData?.attempt_id !== attempt || resultData.quiz_id !== activeQuiz.id ||
          typeof resultData.passed !== "boolean" ||
          ![resultData.score, resultData.total_marks, resultData.percentage].every(Number.isFinite)) {
        throw new Error("Could not verify the quiz result.")
      }
      setQuizResult(resultData)

      if (resultData?.passed) {
        toast.success(`Passed with ${resultData.percentage}%!`)
        handleCompleteActiveLesson()
      } else {
        toast.error(`Score: ${resultData?.percentage || 0}%. You can review the material and try again.`)
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Failed to submit quiz"
      toast.error(msg)
    } finally {
      setIsSubmittingQuiz(false)
    }
  }

  if (isAuthLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (structureLoading) {
    return <div className="flex min-h-svh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>
  }

  if (structureError) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-3">
        <p>Course lessons could not be loaded.</p>
        <button type="button" onClick={() => void refetchStructure()} className="rounded bg-primary px-4 py-2 text-primary-foreground">Try again</button>
      </div>
    )
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        <AppTopBar title="Course Player" />

        {/* 2-Column Main Learning Workspace */}
        <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            
            {/* ======================================================== */}
            {/* CENTER COLUMN: Main Video Player & Transparent Tabs Area */}
            {/* ======================================================== */}
            <main className="lg:col-span-8 space-y-6">
              
              {/* Back to Course Overview Link and Mark Complete Action */}
              <div className="flex items-center justify-between gap-3">
                <Link
                  href={`/courses/${courseId}`}
                  className="inline-flex items-center gap-2 rounded-lg border border-border/80 bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer shadow-xs"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>Back to Course</span>
                </Link>

                <button
                  type="button"
                  onClick={handleCompleteActiveLesson}
                  disabled={completing || currentLesson.id === "empty" || currentLesson.completed}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 px-3.5 py-1.5 text-xs font-semibold hover:bg-emerald-500/20 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" />
                  <span>{currentLesson?.completed ? "Lesson Completed" : "Mark as Complete"}</span>
                </button>
              </div>

              {/* Dynamic Lesson Title */}
              <div className="space-y-1.5">
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-foreground font-sans leading-tight">
                  {currentLesson.title}
                </h1>
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {currentLesson.description || ""}
                </p>
              </div>

              {/* Main 16:9 Interactive Video Player or Live Classroom Portal */}
              {currentLesson?.contentType === "LIVE" ? (
                <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-rose-500/30 bg-card shadow-lg flex flex-col items-center justify-center p-8 text-center bg-gradient-to-b from-rose-500/10 via-card to-card">
                  <div className="size-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-500 mb-4 animate-pulse">
                    <Radio className="size-8" />
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-mono font-semibold tracking-wider uppercase mb-3 border border-rose-500/20">
                    <span className="size-2 rounded-full bg-rose-500 animate-ping mr-1" />
                    Interactive Live Session
                  </span>
                  <h3 className="text-xl font-bold tracking-tight text-foreground mb-2">
                    {currentLesson.title}
                  </h3>
                  <p className="text-xs text-muted-foreground max-w-md mb-6 leading-relaxed">
                    This lesson takes place in the LearnioX Virtual Classroom with live audio/video, screen sharing, interactive polls, collaborative whiteboard, and real-time Q&A.
                  </p>
                  {(currentLesson as any).liveHref ? (
                    <Link
                      href={(currentLesson as any).liveHref}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-sans text-xs font-bold uppercase tracking-wider transition-colors shadow-lg shadow-rose-600/20 cursor-pointer"
                    >
                      <Radio className="size-4 animate-pulse" />
                      Enter Live Classroom
                    </Link>
                  ) : (
                    <p role="status" className="text-xs text-muted-foreground">
                      This live classroom has not been scheduled yet.
                    </p>
                  )}
                </div>
              ) : currentLesson?.contentType === "PDF" && currentLesson.videoUrl ? (
                <iframe title={currentLesson.title} src={currentLesson.videoUrl} className="h-[65vh] w-full rounded-xl border border-border" />
              ) : currentLesson?.contentType === "QUIZ" ? (
                <div className="w-full rounded-2xl border border-border/80 bg-card p-6 sm:p-8 shadow-2xl flex flex-col space-y-6">
                  {/* Quiz Header */}
                  <div className="flex items-center justify-between border-b border-border/60 pb-4">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-mono font-bold uppercase tracking-wider">
                        <Award className="size-3.5" />
                        Knowledge Checkpoint Quiz
                      </span>
                      <h2 className="text-lg sm:text-xl font-bold text-foreground">
                        {activeQuiz?.title || currentLesson.title}
                      </h2>
                    </div>
                    {quizResult ? (
                      <span
                        className={cn(
                          "px-3 py-1 text-xs font-bold font-mono uppercase rounded-full border",
                          quizResult.passed
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                            : "bg-amber-500/10 text-amber-500 border-amber-500/30"
                        )}
                      >
                        {quizResult.passed ? "PASSED" : "NEEDS RETAKE"}
                      </span>
                    ) : (
                      <span className="text-xs font-mono text-muted-foreground">
                        {quizQuestions.length} Questions
                      </span>
                    )}
                  </div>

                  {/* Quiz Result View */}
                  {quizResult ? (
                    <div className="space-y-6 animate-in fade-in-0 duration-300">
                      <div className="rounded-xl border border-border/60 bg-secondary/20 p-6 flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
                        <div>
                          <div className="text-3xl sm:text-4xl font-black font-mono text-foreground mb-1">
                            {quizResult.percentage.toFixed(0)}%
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Score: {quizResult.score} / {quizResult.total_marks} Marks
                          </p>
                        </div>
                        <div className="space-y-1 sm:text-right">
                          <p className="text-xs font-semibold text-foreground">
                            {quizResult.passed
                              ? "Excellent work! You have successfully mastered this checkpoint."
                              : "Review the module content and retake the quiz to improve your score."}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Passing threshold: 70%
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setQuizResult(null)
                            setAttempt(null)
                            setUserQuizAnswers({})
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
                        >
                          <RefreshCw className="size-3.5" />
                          <span>Retake Quiz</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleNextLesson}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
                        >
                          <span>Next Topic</span>
                          <ChevronRight className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : !activeQuiz || !quizQuestions.length ? (
                    <p role="status">No quiz questions available.</p>
                  ) : !attempt ? (
                    <button disabled={isSubmittingQuiz} onClick={startQuiz} className="rounded-xl bg-primary p-3 text-primary-foreground">
                      Start quiz
                    </button>
                  ) : (
                    /* Active Quiz Question Form */
                    <div className="space-y-6">
                      {quizQuestions.map((q: any, qIdx: number) => (
                        <div key={q.id} className="rounded-xl border border-border/60 bg-secondary/20 p-4 sm:p-5 space-y-3">
                          <div className="flex items-start gap-2.5">
                            <span className="size-6 rounded-full bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-mono text-xs font-bold shrink-0">
                              {qIdx + 1}
                            </span>
                            <p className="text-xs sm:text-sm font-semibold text-foreground leading-relaxed pt-0.5">
                              {q.question}
                            </p>
                          </div>

                          <div className="grid grid-cols-1 gap-2 pt-1 pl-8">
                            {(q.options || []).map((opt: any) => {
                              const isSelected = userQuizAnswers[q.id] === opt.id
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    setUserQuizAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: opt.id,
                                    }))
                                  }
                                  className={cn(
                                    "w-full text-left px-3.5 py-2.5 rounded-lg border text-xs transition-all cursor-pointer flex items-center justify-between",
                                    isSelected
                                      ? "bg-primary/10 border-primary text-primary font-medium shadow-xs"
                                      : "bg-background/80 border-border/70 text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                                  )}
                                >
                                  <span>{opt.option_text}</span>
                                  <div
                                    className={cn(
                                      "size-3.5 rounded-full border flex items-center justify-center shrink-0 ml-3",
                                      isSelected ? "border-primary bg-primary" : "border-muted-foreground/40"
                                    )}
                                  >
                                    {isSelected && <div className="size-1.5 rounded-full bg-primary-foreground" />}
                                  </div>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ))}

                      <div className="flex items-center justify-between pt-2">
                        <span className="text-[11px] font-mono text-muted-foreground">
                          Answers selected: {Object.keys(userQuizAnswers).length}
                        </span>
                        <button
                          type="button"
                          disabled={isSubmittingQuiz || Object.keys(userQuizAnswers).length === 0}
                          onClick={handleSubmitQuiz}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer shadow-md"
                        >
                          {isSubmittingQuiz ? (
                            <>
                              <RefreshCw className="size-3.5 animate-spin" />
                              <span>Evaluating...</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="size-3.5" />
                              <span>Submit Quiz & Evaluate</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : currentLesson.contentType === "VIDEO" && currentLesson.videoUrl ? (
                <video
                  ref={videoRef}
                  key={currentLesson.videoUrl}
                  src={currentLesson.videoUrl}
                  controls
                  className="aspect-video w-full rounded-2xl bg-black"
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={handleCompleteActiveLesson}
                  onTimeUpdate={(event) => setCurrentPlaybackTime(event.currentTarget.currentTime)}
                  onLoadedMetadata={(event) => {
                    if (savedPosition > 0) event.currentTarget.currentTime = savedPosition
                  }}
                />
              ) : (
                <div className="rounded-2xl border border-border bg-card p-6">
                  {currentLesson.contentType === "LINK" && currentLesson.videoUrl ? (
                    <a href={currentLesson.videoUrl} target="_blank" rel="noreferrer" className="text-primary underline">Open lesson link</a>
                  ) : currentLesson.transcript ? (
                    <p className="whitespace-pre-wrap text-sm">{currentLesson.transcript}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">This lesson has no available content yet.</p>
                  )}
                </div>
              )}

              {/* ======================================================== */}
              {/* TRANSPARENT TAB BAR & CONTEXTUAL CONTENT AREA            */}
              {/* ======================================================== */}
              <div className="space-y-4">
                {/* Transparent Tab Header Navigation */}
                <div className="flex items-center gap-1 border-b border-border/60 pb-1 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setActiveTab("live")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                      activeTab === "live"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                    )}
                  >
                    <Radio className="size-3.5" />
                    <span>Overview & Live</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("transcript")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                      activeTab === "transcript"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                    )}
                  >
                    <Sparkles className="size-3.5 text-purple-400" />
                    <span>Transcript ({transcriptCues.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("qa")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                      activeTab === "qa"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                    )}
                  >
                    <HelpCircle className="size-3.5" />
                    <span>Q&A ({questionsList.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("notes")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                      activeTab === "notes"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                    )}
                  >
                    <FileText className="size-3.5" />
                    <span>Notes ({notesList.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("discussions")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                      activeTab === "discussions"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                    )}
                  >
                    <MessageSquare className="size-3.5" />
                    <span>Discussions</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("resources")}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer",
                      activeTab === "resources"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                    )}
                  >
                    <Code className="size-3.5" />
                    <span>Resources</span>
                  </button>
                </div>

                {/* Tab Content: Overview & Live */}
                {activeTab === "live" && (
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-4 animate-in fade-in-0 duration-200">
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold text-foreground font-sans">
                        Key Lesson Takeaways
                      </h3>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {currentLesson.description || "No lesson summary available."}
                      </p>
                    </div>



                    {/* Lesson Transcript Snippet */}
                    <div className="pt-3 border-t border-border/60 space-y-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground font-sans">
                        Live Lesson Transcript
                      </span>
                      <p className="text-xs text-muted-foreground/90 font-mono bg-secondary/20 p-3 rounded-lg leading-relaxed">
                        {currentLesson.transcript || "No transcript available."}
                      </p>
                    </div>
                  </div>
                )}

                {/* Tab Content: Synchronized Video Transcript */}
                {activeTab === "transcript" && (
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-4 animate-in fade-in-0 duration-200">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-foreground font-sans flex items-center gap-2">
                          <Sparkles className="size-4 text-purple-400" />
                          <span>AI Whisper Synchronized Transcript</span>
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Click any timestamp badge to jump video playback directly to that sentence.
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Font Size Adjuster */}
                        <div className="flex items-center gap-1 bg-secondary/60 rounded-lg p-0.5 border border-border/60">
                          <button
                            type="button"
                            onClick={() => {
                              const newSize = Math.max(12, contentFontSize - 1)
                              setContentFontSize(newSize)
                              try {
                                const saved = localStorage.getItem("learniox_user_settings")
                                const parsed = saved ? JSON.parse(saved) : {}
                                parsed["editor.fontSize"] = newSize
                                localStorage.setItem("learniox_user_settings", JSON.stringify(parsed))
                              } catch {}
                            }}
                            className="size-6 flex items-center justify-center rounded text-[11px] font-bold text-muted-foreground hover:text-foreground hover:bg-background transition-colors cursor-pointer"
                            title="Decrease text size"
                          >
                            A-
                          </button>
                          <span className="text-[10px] font-mono font-bold px-1 text-muted-foreground">
                            {contentFontSize}px
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const newSize = Math.min(18, contentFontSize + 1)
                              setContentFontSize(newSize)
                              try {
                                const saved = localStorage.getItem("learniox_user_settings")
                                const parsed = saved ? JSON.parse(saved) : {}
                                parsed["editor.fontSize"] = newSize
                                localStorage.setItem("learniox_user_settings", JSON.stringify(parsed))
                              } catch {}
                            }}
                            className="size-6 flex items-center justify-center rounded text-[11px] font-bold text-muted-foreground hover:text-foreground hover:bg-background transition-colors cursor-pointer"
                            title="Increase text size"
                          >
                            A+
                          </button>
                        </div>

                        <input
                          type="text"
                          value={transcriptSearch}
                          onChange={(e) => setTranscriptSearch(e.target.value)}
                          placeholder="Search dialogue..."
                          className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary w-36"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                      {filteredCues.map((cue) => {
                        const isCueActive = currentPlaybackTime >= cue.start && currentPlaybackTime < cue.end
                        return (
                          <div
                            key={cue.id}
                            onClick={() => cue.start >= 0 && handleSeekToTranscript(cue.start, cue.time)}
                            className={cn(
                              "group flex items-start gap-3 p-3 rounded-xl border transition-all cursor-pointer",
                              isCueActive
                                ? "bg-purple-500/10 border-purple-500/40 text-foreground shadow-xs"
                                : "bg-card/40 border-border/50 hover:bg-secondary/40 text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {cue.time && <span
                              className={cn(
                                "shrink-0 px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-colors",
                                isCueActive
                                  ? "bg-purple-500 text-white shadow-xs"
                                  : "bg-secondary text-muted-foreground group-hover:text-foreground"
                              )}
                            >
                              {cue.time}
                            </span>}
                            <p
                              style={{ fontSize: `${contentFontSize}px` }}
                              className={cn(
                                "leading-relaxed transition-colors",
                                isCueActive ? "font-semibold text-foreground" : "text-muted-foreground group-hover:text-foreground"
                              )}
                            >
                              {cue.text}
                            </p>
                          </div>
                        )
                      })}
                      {filteredCues.length === 0 && (
                        <div className="p-8 text-center text-xs text-muted-foreground">
                          No spoken dialogue found matching "{transcriptSearch}"
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Tab Content: Q&A */}
                {activeTab === "qa" && (
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-4 animate-in fade-in-0 duration-200">
                    <form onSubmit={handleAddQuestion} className="space-y-2">
                      <label className="text-xs font-bold text-foreground font-sans">
                        Ask a Question for this Video
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newQuestion}
                          onChange={(e) => setNewQuestion(e.target.value)}
                          placeholder="e.g. How do we prevent agent deadlocks when two remediation actions touch the same pod?"
                          className="flex-1 rounded-xl border border-border/80 bg-background px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors cursor-pointer"
                        >
                          <Send className="size-3.5" />
                          <span>Ask</span>
                        </button>
                      </div>
                    </form>

                    <div className="space-y-3 pt-2">
                      {questionsList.map((q) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-border/60 bg-secondary/30 p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-foreground font-sans">
                              {q.author}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground">
                              At {q.time}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {q.question}
                          </p>
                          <div className="flex items-center gap-4 text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                            <button
                              type="button"
                              onClick={() => handleUpvoteQuestion(q.id)}
                              className="inline-flex items-center gap-1 hover:text-primary transition-colors cursor-pointer"
                            >
                              <ThumbsUp className="size-3" />
                              <span>{q.votes} upvotes</span>
                            </button>
                            <span>{q.answers} instructor answers</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab Content: Notes */}
                {activeTab === "notes" && (
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-4 animate-in fade-in-0 duration-200">
                    <form onSubmit={handleAddNote} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-foreground font-sans">
                          Take Timestamped Study Note
                        </label>
                        <span className="text-[10px] font-mono text-primary font-bold">
                          Timestamp: 06:30
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newNote}
                          onChange={(e) => setNewNote(e.target.value)}
                          placeholder="Type your notes or code memo here..."
                          className="flex-1 rounded-xl border border-border/80 bg-background px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors cursor-pointer"
                        >
                          <Bookmark className="size-3.5" />
                          <span>Save Note</span>
                        </button>
                      </div>
                    </form>

                    <div className="space-y-2 pt-2">
                      {notesList.map((note) => (
                        <div
                          key={note.id}
                          className="flex items-start gap-3 rounded-xl border border-border/60 bg-secondary/30 p-3"
                        >
                          <span className="rounded bg-primary/10 border border-primary/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary shrink-0">
                            {note.time}
                          </span>
                          <p
                            style={{ fontSize: `${contentFontSize}px` }}
                            className="text-muted-foreground leading-relaxed"
                          >
                            {note.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab Content: Discussions */}
                {activeTab === "discussions" && (
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-3 animate-in fade-in-0 duration-200">
                    <h3 className="text-xs font-bold text-foreground font-sans">
                      Community Discussion Thread
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Discuss code challenges, share agent workflows, and collaborate with peer engineers.
                    </p>
                    <div className="rounded-xl border border-dashed border-border/80 bg-secondary/20 p-6 text-center text-xs text-muted-foreground">
                      Join the discussion for <strong className="text-foreground">{currentLesson.title}</strong>
                    </div>
                  </div>
                )}

                {/* Tab Content: Resources */}
                {activeTab === "resources" && (
                  <div className="rounded-2xl border border-border/80 bg-card/60 p-5 space-y-3 animate-in fade-in-0 duration-200">
                    <h3 className="text-xs font-bold text-foreground font-sans">
                      No additional resources available.
                    </h3>
                  </div>
                )}
              </div>
            </main>

            {/* ======================================================== */}
            {/* RIGHT COLUMN: Course Playlist / Curriculum Card Panel    */}
            {/* ======================================================== */}
            <aside className="lg:col-span-4 w-full">
              <div className="sticky top-6 rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-sm space-y-4">
                
                {/* Playlist Card Header */}
                <div className="space-y-2 border-b border-border/60 pb-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-primary font-mono uppercase">
                      {courseDetail?.category?.name || "Course"}
                    </span>
                    <span className="text-xs font-bold font-mono text-primary">
                      {Math.max(1, currentLessonIndex + 1)} / {Math.max(1, totalCount)}
                    </span>
                  </div>

                  <h2 className="text-sm font-bold tracking-tight text-foreground font-sans leading-snug">
                    {courseDetail?.title || "Course"}
                  </h2>

                  <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                    {courseDetail?.subtitle || ""}
                  </p>

                  {/* Playlist Progress Track */}
                  <div className="space-y-1 pt-1">
                    <p className="text-[11px] text-muted-foreground">{completedCount} of {totalCount} lessons completed</p>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.round((completedCount / Math.max(1, totalCount)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Scrollable Playlist Modules & Lessons */}
                <div className="max-h-[380px] overflow-y-auto no-scrollbar space-y-4 pr-1">
                  {modules.map((mod) => (
                    <div key={mod.id} className="space-y-1.5">
                      {/* Module Section Title Header */}
                      <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80 font-sans">
                        {mod.title}
                      </div>

                      {/* Module Lessons List */}
                      <div className="space-y-1">
                        {mod.lessons.map((lesson) => {
                          const isActive = lesson.id === activeLessonId

                          return (
                            <button
                              key={lesson.id}
                              type="button"
                              onClick={() => {
                                setActiveLessonId(lesson.id)
                                setIsPlaying(false)
                              }}
                              className={cn(
                                "w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-all cursor-pointer group",
                                isActive
                                  ? "bg-primary/10 border border-primary/30 text-primary font-semibold shadow-xs"
                                  : "text-muted-foreground hover:text-foreground hover:bg-secondary/60 border border-transparent"
                              )}
                            >
                              <div className="mt-0.5 shrink-0">
                                {isActive ? (
                                  <div className="size-3.5 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-[9px] font-bold animate-pulse">
                                    ▶
                                  </div>
                                ) : lesson.completed ? (
                                  <CheckCircle2 className="size-3.5 text-emerald-500" />
                                ) : (
                                  <div className="size-3.5 rounded-full border border-border" />
                                )}
                              </div>

                              <div className="grid leading-tight truncate flex-1 min-w-0">
                                <span
                                  className={cn(
                                    "truncate font-medium font-sans text-xs",
                                    isActive
                                      ? "text-primary font-bold"
                                      : "text-foreground group-hover:text-primary"
                                  )}
                                >
                                  {lesson.title}
                                </span>
                                <span className="text-[10px] text-muted-foreground font-mono mt-0.5">
                                  {lesson.readTime} • {lesson.duration}
                                </span>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Bottom Topic Switcher Buttons */}
                <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={currentLessonIndex === 0}
                    onClick={handlePrevLesson}
                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer font-medium"
                  >
                    <ChevronLeft className="size-3.5" />
                    <span>Previous Topic</span>
                  </button>

                  <button
                    type="button"
                    disabled={currentLessonIndex === allLessons.length - 1}
                    onClick={handleNextLesson}
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:text-primary/90 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <span>Next Topic</span>
                    <ChevronRight className="size-3.5" />
                  </button>
                </div>

              </div>
            </aside>

          </div>
        </div>

        {/* Floating AI Doubt Resolver Action Button */}
        <div className="fixed bottom-6 right-6 z-40">
          <button
            type="button"
            onClick={() => setIsTutorOpen(true)}
            className="group relative flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold text-xs shadow-xl shadow-indigo-500/30 border border-white/20 transition-all hover:scale-105 active:scale-95 cursor-pointer"
          >
            <span className="relative flex size-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full size-2 bg-emerald-400" />
            </span>
            <Sparkles className="size-4 text-amber-300" />
            <span>Ask 24/7 AI Tutor</span>
          </button>
        </div>

        {/* Contextual AI Tutor Drawer */}
        <AITutorDrawer
          isOpen={isTutorOpen}
          onClose={() => setIsTutorOpen(false)}
          courseId={courseId}
          institutionId={courseDetail?.institution_id}
          courseTitle={(courseDetail?.title || "Course")}
          lessonId={activeLessonId}
          lessonTitle={currentLesson.title}
          lessonContext={currentLesson.description}
          materials={tutorMaterials}
        />
      </SidebarInset>
    </SidebarProvider>
  )
}
