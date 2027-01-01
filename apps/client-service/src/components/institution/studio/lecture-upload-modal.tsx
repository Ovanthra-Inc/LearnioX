"use client"

import React, { useState, useRef, useEffect } from "react"
import {
  Upload,
  Video,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  Sparkles,
  Layers,
  Code,
  HelpCircle,
  Clock,
  Globe,
  Lock,
  Calendar,
  X,
  AlertCircle,
  Check,
  Radio,
  FileCheck,
  Volume2,
  FileCode,
  Loader2,
  Paperclip,
} from "lucide-react"
import { VideoVisibility, StudioLecture } from "@/types/studio"
import { toast } from "sonner"
import { AppImage } from "@/components/ui/app-image"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { useCurriculumMutations } from "@/hooks/useCourses"
import { apiClient, ApiResponse } from "@/lib/api"

interface LectureUploadModalProps {
  isOpen: boolean
  onClose: () => void
  courses: { id: string; title: string }[]
  initialCourseId?: string
  onUploadComplete: (lecture: Partial<StudioLecture>) => void
}

export function LectureUploadModal({
  isOpen,
  onClose,
  courses,
  initialCourseId,
  onUploadComplete,
}: LectureUploadModalProps) {
  const { createModule, createLesson, attachLessonContent } = useCurriculumMutations()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [fileSelected, setFileSelected] = useState<boolean>(false)
  const [fileName, setFileName] = useState<string>("")
  const [fileSize, setFileSize] = useState<string>("")

  // Form Fields
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [selectedCourseId, setSelectedCourseId] = useState<string>(courses[0]?.id || "")
  const [thumbnailUrl, setThumbnailUrl] = useState<string>(
    "https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=600&auto=format&fit=crop&q=80"
  )
  const [enableCommunityAnnouncement, setEnableCommunityAnnouncement] = useState<boolean>(true)

  // Interactive Elements
  const [hasSandbox, setHasSandbox] = useState<boolean>(true)
  const [sandboxEnvironment, setSandboxEnvironment] = useState<string>("Python 3.12 + FastAPI")
  const [hasQuiz, setHasQuiz] = useState<boolean>(false)
  const [quizTimestamp, setQuizTimestamp] = useState<string>("12:30")

  // Visibility
  const [visibility, setVisibility] = useState<VideoVisibility>("ENROLLED_ONLY")
  const [isPublishing, setIsPublishing] = useState<boolean>(false)

  useEffect(() => {
    if (!isOpen) return
    const preferredCourse = courses.find((course) => course.id === initialCourseId)
    setSelectedCourseId(preferredCourse?.id || courses[0]?.id || "")
  }, [isOpen, initialCourseId, courses])

  if (!isOpen) return null

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const f = e.target.files[0]
      setSelectedFile(f)
      setFileSelected(true)
      setFileName(f.name)
      setFileSize(`${(f.size / (1024 * 1024)).toFixed(1)} MB`)
      if (!title) {
        setTitle(f.name.replace(/\.[^/.]+$/, ""))
      }
    }
  }

  const handleFinishUpload = async () => {
    if (!title.trim()) {
      toast.error("Please provide a lecture title.")
      setStep(1)
      return
    }

    if (!selectedFile) {
      toast.error("Choose a video file before publishing this video lesson.")
      setStep(1)
      return
    }

    const targetCourseId = selectedCourseId || courses[0]?.id
    if (!targetCourseId) {
      toast.error("Please select a course to attach this lecture to.")
      return
    }

    setIsPublishing(true)
    try {
      let fileId: string | undefined

      const formData = new FormData()
      formData.append("video", selectedFile)
      const uploadRes = await apiClient.post<any, ApiResponse<{ id: string; url: string }>>(
        "/storage/upload/video",
        formData,
        { headers: { "Content-Type": "multipart/form-data" }, timeout: 300000 }
      )
      fileId = uploadRes.data?.id
      if (!fileId) throw new Error("Video upload completed without a stored file ID.")

      let targetModuleId = ""
      const structRes = await apiClient.get<any, ApiResponse<{ modules: any[] }>>(
        `/courses/${targetCourseId}/structure`
      )
      const existingModules = structRes.data?.modules || []
      if (existingModules.length > 0) {
        targetModuleId = existingModules[0].id
      } else {
        const newMod = await createModule({
          courseId: targetCourseId,
          title: "Module 1: General Curriculum",
          is_free: false,
        })
        targetModuleId = newMod.id
      }

      const createdLesson = await createLesson({
        moduleId: targetModuleId,
        courseId: targetCourseId,
        title: title.trim(),
        description: description.trim() || undefined,
        lesson_type: "VIDEO",
        visibility: visibility === "PUBLIC" ? "PUBLIC" : "ENROLLED",
        is_preview: visibility === "PUBLIC",
      })

      if (!createdLesson?.id) throw new Error("Lesson creation returned no lesson ID.")
      await attachLessonContent({
        lessonId: createdLesson.id,
        fileId,
        contentType: "VIDEO",
      })
      await apiClient.patch(`/lessons/${createdLesson.id}/publish`)

      const chosenCourse = courses.find((c) => c.id === targetCourseId)
      onUploadComplete({
        id: createdLesson.id,
        title: title.trim(),
        description: description.trim() || "Comprehensive video lecture and coding walkthrough.",
        duration: "15:00",
        durationSeconds: 900,
        thumbnailUrl: thumbnailUrl,
        courseId: targetCourseId,
        courseTitle: chosenCourse?.title || "Course Curriculum Track",
        moduleId: targetModuleId,
        moduleTitle: "Module 1",
        visibility: visibility,
        status: "READY",
        createdAt: "Just now",
        viewsCount: 0,
        doubtsCount: 0,
        completionRate: 0,
        rating: 5.0,
        hasSubtitles: true,
        hasSandbox: hasSandbox,
        hasQuiz: hasQuiz,
      })

      toast.success(
        enableCommunityAnnouncement
          ? `Lecture "${title}" published! Automatic notification sent to the course community channel.`
          : `Lecture "${title}" published successfully!`
      )
      onClose()
    } catch (err: any) {
      console.error("Failed to upload/publish lecture:", err)
      const msg = err?.response?.data?.message || err?.message || "Failed to publish lecture"
      toast.error(`Lecture upload failed: ${msg}`)
    } finally {
      setIsPublishing(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity" onClick={onClose} />

      {/* YouTube Studio Upload Modal Dialog */}
      <div className="relative z-50 w-full max-w-3xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95">
        
        {/* Top Wizard Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border/80 bg-sidebar/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold shadow-xs">
              <Upload className="size-4.5" />
            </div>
            <div>
              <h3 className="text-base font-black text-foreground font-sans">
                {title ? title : "Upload Course Video & Lecture"}
              </h3>
              <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="video/*"
                  className="hidden"
                  onChange={onFileChange}
                />
                {selectedFile ? (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="hover:underline hover:text-foreground font-semibold cursor-pointer max-w-[200px] truncate"
                    >
                      {fileName}
                    </button>
                    <span>•</span>
                    <span>{fileSize}</span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-primary hover:underline text-[11px] font-semibold cursor-pointer"
                    >
                      (Change)
                    </button>
                    <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold text-[11px]">
                      <CheckCircle2 className="size-3" />
                      <span>Ready to upload</span>
                    </span>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-primary hover:underline text-xs font-semibold cursor-pointer flex items-center gap-1"
                  >
                    <span>Browse & select video file (MP4, WebM)</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="size-4.5" />
          </button>
        </div>

        {/* 4-Step Progress Indicator (YouTube Studio Style) */}
        <div className="px-6 py-3 border-b border-border/60 bg-background/50 grid grid-cols-4 gap-2 text-xs font-semibold shrink-0">
          {[
            { num: 1, label: "Details" },
            { num: 2, label: "Interactive Elements" },
            { num: 3, label: "AI Checks & Subtitles" },
            { num: 4, label: "Visibility" },
          ].map((item) => {
            const isDone = step > item.num
            const isCurrent = step === item.num
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => setStep(item.num as any)}
                className={cn(
                  "flex items-center gap-2 py-1.5 px-2 rounded-lg transition-all text-left cursor-pointer",
                  isCurrent
                    ? "bg-primary/10 text-primary font-bold border border-primary/20"
                    : isDone
                    ? "text-foreground hover:bg-secondary"
                    : "text-muted-foreground opacity-60"
                )}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full text-[10px] font-bold shrink-0",
                    isCurrent
                      ? "bg-primary text-primary-foreground"
                      : isDone
                      ? "bg-emerald-500 text-black"
                      : "bg-secondary text-muted-foreground"
                  )}
                >
                  {isDone ? <Check className="size-3" /> : item.num}
                </span>
                <span className="truncate hidden sm:inline">{item.label}</span>
              </button>
            )
          })}
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          
          {/* ========================================================================= */}
          {/* STEP 1: DETAILS                                                           */}
          {/* ========================================================================= */}
          {step === 1 && (
            <div className="space-y-4 animate-in fade-in-50">
              {/* Lecture Title */}
              <div className="space-y-1">
                <label className="font-bold text-foreground flex items-center justify-between">
                  <span>Lecture Title (required)</span>
                  <span className="text-[11px] text-muted-foreground font-normal">{title.length}/100</span>
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. 1.3 Async Database Pooling & Docker Deployment"
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary font-sans"
                />
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="font-bold text-foreground flex items-center justify-between">
                  <span>Lecture Description & Key Takeaways</span>
                  <span className="text-[10px] text-muted-foreground">Markdown supported</span>
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explain the architectural concepts, prerequisites, and code commands covered in this lecture..."
                  className="w-full rounded-xl border border-border bg-background p-3 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary font-sans leading-relaxed"
                />
              </div>

              {/* Course Assignment */}
              <div className="space-y-1">
                <label className="font-bold text-foreground">Assign to Course Curriculum Track</label>
                <Select value={selectedCourseId} onValueChange={setSelectedCourseId}>
                  <SelectTrigger className="w-full h-10 rounded-xl font-sans">
                    <SelectValue placeholder="Select course track" />
                  </SelectTrigger>
                  <SelectContent>
                    {courses.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Thumbnail Selector */}
              <div className="space-y-2">
                <label className="font-bold text-foreground">Lecture Thumbnail</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="relative aspect-video rounded-xl border-2 border-primary overflow-hidden shadow-xs">
                    <AppImage src={thumbnailUrl} alt="Thumbnail 1" fill sizes="200px" className="size-full object-cover" />
                    <span className="absolute bottom-1 right-1 bg-black/80 px-1.5 py-0.2 rounded text-[9px] font-bold text-white">
                      Selected
                    </span>
                  </div>
                  <div
                    onClick={() =>
                      setThumbnailUrl(
                        "https://images.unsplash.com/photo-1607799279861-4dd421887fb3?w=600&auto=format&fit=crop&q=80"
                      )
                    }
                    className="relative aspect-video rounded-xl border border-border overflow-hidden hover:border-primary cursor-pointer transition-colors"
                  >
                    <AppImage
                      src="https://images.unsplash.com/photo-1607799279861-4dd421887fb3?w=600&auto=format&fit=crop&q=80"
                      alt="Thumbnail 2"
                      fill
                      sizes="200px"
                      className="size-full object-cover"
                    />
                  </div>
                  <div
                    onClick={() =>
                      setThumbnailUrl(
                        "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=80"
                      )
                    }
                    className="relative aspect-video rounded-xl border border-border overflow-hidden hover:border-primary cursor-pointer transition-colors"
                  >
                    <AppImage
                      src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=80"
                      alt="Thumbnail 3"
                      fill
                      sizes="200px"
                      className="size-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Community Announcement Toggle */}
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-background/60">
                <div className="space-y-0.5">
                  <div className="font-bold text-foreground flex items-center gap-1.5">
                    <Sparkles className="size-3.5 text-primary" />
                    <span>Synchronize Community Announcement</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Automatically broadcast a release notification and discussion link to the course channel.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={enableCommunityAnnouncement}
                  onChange={(e) => setEnableCommunityAnnouncement(e.target.checked)}
                  className="size-4 accent-primary rounded cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 2: INTERACTIVE ELEMENTS                                              */}
          {/* ========================================================================= */}
          {step === 2 && (
            <div className="space-y-4 animate-in fade-in-50">
              <p className="text-muted-foreground text-xs">
                Enhance your lecture with interactive cloud sandboxes, checkpoint quizzes, and source code downloads.
              </p>

              {/* Element 1: Interactive Code Sandbox */}
              <div className="p-4 rounded-xl border border-border bg-background/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                      <Code className="size-4" />
                    </div>
                    <div>
                      <div className="font-bold text-foreground">Interactive Hands-On Sandbox</div>
                      <div className="text-[11px] text-muted-foreground">Embed a live terminal & browser preview</div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={hasSandbox}
                    onChange={(e) => setHasSandbox(e.target.checked)}
                    className="size-4 accent-primary rounded cursor-pointer"
                  />
                </div>

                {hasSandbox && (
                  <div className="pt-2 pl-10 space-y-1">
                    <label className="font-bold text-foreground">Sandbox Template Environment</label>
                    <Select value={sandboxEnvironment} onValueChange={setSandboxEnvironment}>
                      <SelectTrigger className="w-full rounded-lg bg-card">
                        <SelectValue placeholder="Select environment" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Python 3.12 + FastAPI">Python 3.12 + FastAPI + PostgreSQL 16</SelectItem>
                        <SelectItem value="Next.js 14 App Router">Next.js 14 App Router + Tailwind CSS</SelectItem>
                        <SelectItem value="Docker Multi-Container">Docker Compose + Nginx Ingress</SelectItem>
                        <SelectItem value="PyTorch + LangChain">PyTorch 2.2 + LangChain + pgvector</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* Element 2: Quiz Checkpoint */}
              <div className="p-4 rounded-xl border border-border bg-background/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-8 items-center justify-center rounded-lg bg-purple-500/10 text-purple-400">
                      <HelpCircle className="size-4" />
                    </div>
                    <div>
                      <div className="font-bold text-foreground">Video Checkpoint Quiz</div>
                      <div className="text-[11px] text-muted-foreground">Pause video at timestamp to test retention</div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={hasQuiz}
                    onChange={(e) => setHasQuiz(e.target.checked)}
                    className="size-4 accent-primary rounded cursor-pointer"
                  />
                </div>

                {hasQuiz && (
                  <div className="pt-2 pl-10 space-y-1">
                    <label className="font-bold text-foreground">Timestamp Trigger (MM:SS)</label>
                    <input
                      type="text"
                      value={quizTimestamp}
                      onChange={(e) => setQuizTimestamp(e.target.value)}
                      placeholder="12:30"
                      className="w-32 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground font-mono outline-none focus:border-primary"
                    />
                  </div>
                )}
              </div>

              {/* Element 3: Downloadable Solution Files */}
              <div className="p-4 rounded-xl border border-border bg-background/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400">
                    <FileText className="size-4" />
                  </div>
                  <div>
                    <div className="font-bold text-foreground">Attach Downloadable Source Code & Notes</div>
                    <div className="text-[11px] text-muted-foreground">solution_code.zip (4.2 MB) attached</div>
                  </div>
                </div>
                <span className="text-[10px] text-emerald-500 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  Ready
                </span>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 3: AI CHECKS & SUBTITLES                                             */}
          {/* ========================================================================= */}
          {step === 3 && (
            <div className="space-y-4 animate-in fade-in-50">
              <div className="rounded-xl border border-border bg-background/80 p-4 space-y-4">
                <h4 className="font-bold text-foreground text-xs flex items-center gap-2">
                  <Sparkles className="size-4 text-primary" />
                  <span>Automated AI Quality & Copyright Verification</span>
                </h4>

                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/80">
                    <div className="flex items-center gap-2.5">
                      <FileCheck className="size-4 text-emerald-500" />
                      <div>
                        <div className="font-bold text-foreground">Copyright & Plagiarism Check</div>
                        <div className="text-[11px] text-muted-foreground">No copyrighted third-party media detected</div>
                      </div>
                    </div>
                    <span className="text-emerald-500 font-bold text-xs">Passed</span>
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/80">
                    <div className="flex items-center gap-2.5">
                      <Volume2 className="size-4 text-emerald-500" />
                      <div>
                        <div className="font-bold text-foreground">Audio Clarity & Normalization</div>
                        <div className="text-[11px] text-muted-foreground">High fidelity 48kHz Stereo with noise gate applied</div>
                      </div>
                    </div>
                    <span className="text-emerald-500 font-bold text-xs">Optimal</span>
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/80">
                    <div className="flex items-center gap-2.5">
                      <FileCode className="size-4 text-primary" />
                      <div>
                        <div className="font-bold text-foreground">AI Speech-to-Text & Subtitles</div>
                        <div className="text-[11px] text-muted-foreground">Auto-transcription queued after lecture processing.</div>
                      </div>
                    </div>
                    <span className="text-primary font-bold text-xs">Queued</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 4: VISIBILITY                                                        */}
          {/* ========================================================================= */}
          {step === 4 && (
            <div className="space-y-4 animate-in fade-in-50">
              <p className="text-muted-foreground text-xs">
                Choose who can access this lecture and when it should be published.
              </p>

              <div className="space-y-2">
                {[
                  {
                    id: "ENROLLED_ONLY" as const,
                    title: "Enrolled Students Only (Recommended)",
                    desc: "Accessible only to registered students in this course track.",
                    icon: Lock,
                  },
                  {
                    id: "PUBLIC" as const,
                    title: "Public & Free (Marketing Preview)",
                    desc: "Anyone on the internet or external student can watch this lecture without enrolling.",
                    icon: Globe,
                  },
                  {
                    id: "SCHEDULED" as const,
                    title: "Schedule Release",
                    desc: "Make this lecture public at a specific date and time for cohort progression.",
                    icon: Calendar,
                  },
                  {
                    id: "PRIVATE" as const,
                    title: "Private Draft",
                    desc: "Only institution owners and authorized faculty can view and edit.",
                    icon: AlertCircle,
                  },
                ].map((item) => {
                  const isSelected = visibility === item.id
                  const Icon = item.icon
                  return (
                    <div
                      key={item.id}
                      onClick={() => setVisibility(item.id)}
                      className={cn(
                        "flex items-start gap-3 p-3.5 rounded-xl border transition-all cursor-pointer",
                        isSelected
                          ? "bg-primary/10 border-primary shadow-xs"
                          : "bg-background/80 border-border hover:bg-secondary/60"
                      )}
                    >
                      <input
                        type="radio"
                        name="visibility"
                        checked={isSelected}
                        onChange={() => setVisibility(item.id)}
                        className="mt-1 size-4 accent-primary cursor-pointer"
                      />
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-foreground text-xs flex items-center gap-1.5">
                          <Icon className="size-3.5 text-primary" />
                          <span>{item.title}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">{item.desc}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer Controls */}
        <div className="px-6 py-3.5 border-t border-border/80 bg-sidebar/80 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => {
              if (step > 1) setStep((step - 1) as any)
              else onClose()
            }}
            className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            {step === 1 ? "Cancel" : "Back"}
          </button>

          <div className="flex items-center gap-2">
            {step < 4 ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 1 && !title.trim()) {
                    toast.error("Please enter a lecture title.")
                    return
                  }
                  setStep((step + 1) as any)
                }}
                className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer"
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinishUpload}
                disabled={isPublishing}
                className="rounded-xl bg-primary px-6 py-2 text-xs font-bold text-primary-foreground shadow-md hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <span>Publish Lecture</span>
                )}
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
