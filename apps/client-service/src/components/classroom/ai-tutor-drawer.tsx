"use client"

import React, { useState, useRef, useEffect } from "react"
import {
  Sparkles,
  Bot,
  Send,
  X,
  BookOpen,
  Lightbulb,
  CheckCircle2,
  Loader2,
  ChevronRight,
  Clock,
  RotateCcw,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { apiClient, ApiResponse } from "@/lib/api"

export interface TutorMessage {
  id: string
  sender: "user" | "tutor"
  text: string
  confidence?: number
  suggested_followups?: string[]
  citations?: string[]
  timestamp: string
}

interface AITutorDrawerProps {
  isOpen: boolean
  onClose: () => void
  courseId: string
  institutionId?: string
  courseTitle: string
  lessonId: string
  lessonTitle: string
  lessonContext?: string
  materials?: { id: string; title: string; text: string }[]
  onSeekVideo?: (seconds: number) => void
}

type ExplanationTone = "socratic" | "concise" | "detailed"

const TONE_LABELS: Record<ExplanationTone, { label: string; icon: string; desc: string }> = {
  socratic: { label: "Socratic", icon: "🧠", desc: "Guides with hints & questions" },
  concise: { label: "Concise", icon: "⚡", desc: "Direct, code-focused answers" },
  detailed: { label: "Detailed", icon: "📚", desc: "Comprehensive in-depth theory" },
}

function renderFormattedText(text: string): React.ReactNode {
  const segments = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return segments.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
          {part.slice(1, -1)}
        </code>
      )
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>
  })
}

export function AITutorDrawer({
  isOpen,
  onClose,
  courseId,
  institutionId,
  courseTitle,
  lessonId,
  lessonTitle,
  lessonContext,
  materials = [],
}: AITutorDrawerProps) {
  // Personalized explanation tone preference
  const [tone, setTone] = useState<ExplanationTone>("socratic")
  const [showToneMenu, setShowToneMenu] = useState(false)

  // Load saved tone preference from user settings
  useEffect(() => {
    try {
      const saved = localStorage.getItem("learniox_user_settings")
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed["ai.explanationTone"] && ["socratic", "concise", "detailed"].includes(parsed["ai.explanationTone"])) {
          setTone(parsed["ai.explanationTone"] as ExplanationTone)
        }
      }
    } catch {}
  }, [])

  const handleToneChange = (newTone: ExplanationTone) => {
    setTone(newTone)
    setShowToneMenu(false)
    try {
      const saved = localStorage.getItem("learniox_user_settings")
      const parsed = saved ? JSON.parse(saved) : {}
      parsed["ai.explanationTone"] = newTone
      localStorage.setItem("learniox_user_settings", JSON.stringify(parsed))
      toast.success(`Tutor tone updated to ${TONE_LABELS[newTone].label}`)
    } catch {}
  }

  const [messages, setMessages] = useState<TutorMessage[]>([
    {
      id: "welcome-1",
      sender: "tutor",
      text: `Hello! I'm your LearnioX 24/7 AI Teaching Assistant for **${courseTitle}**. I have context on **${lessonTitle}**. Ask me any conceptual doubt, request an intuitive analogy, or ask for code walkthroughs!`,
      suggested_followups: [
        "What are the core takeaways of this lesson?",
        "Can you explain the main concept with a real-world analogy?",
        "What are common edge cases or anti-patterns to avoid?",
      ],
      timestamp: "Just now",
    },
  ])

  const [inputQuery, setInputQuery] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  // Auto-scroll to bottom of messages
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
      setTimeout(() => inputRef.current?.focus(), 150)
    }
  }, [messages, isOpen])

  const handleSendMessage = async (queryText?: string) => {
    const textToSend = (queryText || inputQuery).trim()
    if (!textToSend || isLoading) return

    const userMessage: TutorMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    }

    setMessages((prev) => [...prev, userMessage])
    setInputQuery("")
    setIsLoading(true)

    const tutorMsgId = `tutor-${Date.now()}`
    let streamedText = ""

    // Send relevant excerpts so long courses do not produce oversized requests.
    const terms = new Set(textToSend.toLowerCase().match(/\w{3,}/g) || [])
    const selectedMaterials = materials.map((material) => {
      let best = material.text.slice(0, 1600)
      let score = -1
      for (let start = 0; start < material.text.length; start += 1200) {
        const chunk = material.text.slice(start, start + 1600)
        const words = new Set(chunk.toLowerCase().match(/\w{3,}/g) || [])
        const overlap = [...terms].filter((term) => words.has(term)).length
        if (overlap > score) { score = overlap; best = chunk }
      }
      return { ...material, text: best, score }
    }).sort((a, b) => b.score - a.score || Number(b.id === lessonId) - Number(a.id === lessonId))
      .slice(0, 8).map(({ id, title, text }) => ({ id, title, text }))

    const requestBody = {
      student_question: textToSend,
      course_id: courseId,
      lesson_id: lessonId,
      explanation_tone: tone,
      context_snippet: lessonContext || "",
      materials: selectedMaterials,
    }

    // Attempt real-time SSE streaming from /api/v1/ai/tutor/ask/stream
    abortControllerRef.current?.abort()
    const abortController = new AbortController()
    abortControllerRef.current = abortController
    try {
      const response = await fetch("/api/v1/ai/tutor/ask/stream", {
        method: "POST",
        credentials: "include",
        signal: abortController.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(institutionId ? { "X-Institution-ID": institutionId } : {}),
        },
        body: JSON.stringify(requestBody),
      })

      if (response.ok && response.body) {
        const reader = response.body.getReader()
        const decoder = new TextDecoder("utf-8")
        let buffer = ""
        let finished = false

        // Mount initial empty tutor message
        setMessages((prev) => [
          ...prev,
          {
            id: tutorMsgId,
            sender: "tutor",
            text: "",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ])
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split("\n")
          buffer = lines.pop() || ""

          for (const line of lines) {
            const trimmed = line.trim()
            if (trimmed.startsWith("data: ")) {
              try {
                const eventData = JSON.parse(trimmed.slice(6))
                if (eventData.type === "token") {
                  streamedText += eventData.content
                  setMessages((prev) =>
                    prev.map((m) => (m.id === tutorMsgId ? { ...m, text: streamedText } : m))
                  )
                } else if (eventData.type === "done") {
                  finished = true
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === tutorMsgId
                        ? {
                            ...m,
                            text: streamedText,
                            citations: eventData.citations || [],
                            suggested_followups: eventData.suggested_followups || [],
                            confidence: eventData.confidence ?? 0,
                          }
                        : m
                    )
                  )
                }
              } catch {
                // Ignore parse errors on partial frames
              }
            }
          }
        }
        if (abortController.signal.aborted) return
        if (!finished || !streamedText.trim()) throw new Error("Tutor response interrupted")
        setIsLoading(false)
        return
      }
    } catch {
      if (abortController.signal.aborted) {
        return
      }
      if (streamedText) {
        setMessages((prev) => prev.map((m) => m.id === tutorMsgId ? { ...m, text: streamedText + "\n\nThe response was interrupted. Please try again." } : m))
        setIsLoading(false)
        return
      }
      setMessages((prev) => prev.filter((m) => m.id !== tutorMsgId))
      // Stream fetch failed, fall through to fallback
    }

    if (abortController.signal.aborted) {
      return
    }

    // Synchronous fallback if streaming is unavailable
    try {
      const res = await apiClient.post<any, ApiResponse<{
        answer: string
        confidence?: number
        suggested_followups?: string[]
        citations?: string[]
      }>>("/ai/tutor/ask", requestBody, {
        signal: abortController.signal,
        ...(institutionId ? { headers: { "X-Institution-ID": institutionId } } : {}),
      })

      if (abortController.signal.aborted) return

      const tutorData = res.data
      const tutorMessage: TutorMessage = {
        id: tutorMsgId,
        sender: "tutor",
        text: tutorData?.answer || "The tutor could not provide an answer. Please try again.",
        confidence: tutorData?.confidence ?? 0,
        suggested_followups: tutorData?.suggested_followups || [],
        citations: tutorData?.citations || [],
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      }

      setMessages((prev) => [...prev, tutorMessage])
    } catch {
      if (abortController.signal.aborted) return
      const fallbackMessage: TutorMessage = {
        id: `tutor-fb-${Date.now()}`,
        sender: "tutor",
        text: "The AI tutor is currently unavailable. Please try again later.",
        confidence: 0,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      }
      setMessages((prev) => [...prev, fallbackMessage])
    } finally {
      if (!abortController.signal.aborted) setIsLoading(false)
    }
  }

  const handleClearHistory = () => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setIsLoading(false)
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: "tutor",
        text: `Conversation restarted. Ask any question about **${lessonTitle}**!`,
        suggested_followups: [
          "Summarize the key architectural decisions.",
          "Provide a concise cheat-sheet for this topic.",
        ],
        timestamp: "Just now",
      },
    ])
    toast.info("Tutor conversation restarted.")
  }

  const hasStreamingTutorText =
    isLoading &&
    messages.length > 0 &&
    messages[messages.length - 1]?.sender === "tutor" &&
    messages[messages.length - 1].text.trim().length > 0

  if (!isOpen) return null

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md sm:max-w-lg flex-col border-l border-border/80 bg-background/95 backdrop-blur-xl shadow-2xl transition-all duration-300 ease-in-out">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border/70 p-4 bg-card/60">
        <div className="flex items-center gap-3">
          <div className="relative flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/20">
            <Sparkles className="size-5" />
            <span className="absolute -bottom-0.5 -right-0.5 flex size-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full size-2.5 bg-emerald-500" />
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">AI Doubt Resolver</h3>
              <span className="px-1.5 py-0.2 rounded text-[10px] font-extrabold bg-primary/15 text-primary border border-primary/20">
                24/7 TUTOR
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate max-w-[170px] sm:max-w-[220px]">
              Context: {lessonTitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Tone Selector Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowToneMenu((v) => !v)}
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-border/80 bg-secondary/60 hover:bg-secondary text-[11px] font-medium text-foreground transition-colors cursor-pointer"
              title="Change AI Tutor explanation tone"
            >
              <span>{TONE_LABELS[tone].icon}</span>
              <span className="hidden sm:inline">{TONE_LABELS[tone].label}</span>
              <span className="text-[9px] text-muted-foreground">▾</span>
            </button>
            {showToneMenu && (
              <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-border bg-card p-1 shadow-2xl z-50 animate-in fade-in-0 duration-150">
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50 mb-1">
                  Explanation Tone
                </div>
                {(["socratic", "concise", "detailed"] as ExplanationTone[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleToneChange(t)}
                    className={cn(
                      "w-full flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer",
                      tone === t
                        ? "bg-primary/15 text-primary font-bold"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                  >
                    <span className="text-sm mt-0.5">{TONE_LABELS[t].icon}</span>
                    <div className="flex flex-col">
                      <span>{TONE_LABELS[t].label}</span>
                      <span className="text-[10px] text-muted-foreground font-normal leading-tight">
                        {TONE_LABELS[t].desc}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleClearHistory}
            title="Restart conversation"
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
          >
            <RotateCcw className="size-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Quick Prompt Chips */}
      <div className="flex items-center gap-2 px-4 py-2 bg-muted/30 border-b border-border/40 overflow-x-auto no-scrollbar">
        <span className="text-[10px] font-bold text-muted-foreground shrink-0 uppercase tracking-wider">
          Quick:
        </span>
        <button
          type="button"
          onClick={() => handleSendMessage("Explain the core concept in simpler terms with an analogy.")}
          className="shrink-0 px-2.5 py-1 text-[11px] font-medium rounded-full bg-secondary/80 hover:bg-secondary text-secondary-foreground transition-colors cursor-pointer"
        >
          💡 Simpler Terms
        </button>
        <button
          type="button"
          onClick={() => handleSendMessage("Give a practical code example for this lesson.")}
          className="shrink-0 px-2.5 py-1 text-[11px] font-medium rounded-full bg-secondary/80 hover:bg-secondary text-secondary-foreground transition-colors cursor-pointer"
        >
          💻 Code Example
        </button>
        <button
          type="button"
          onClick={() => handleSendMessage("What are common interview questions on this topic?")}
          className="shrink-0 px-2.5 py-1 text-[11px] font-medium rounded-full bg-secondary/80 hover:bg-secondary text-secondary-foreground transition-colors cursor-pointer"
        >
          🎯 Interview Qs
        </button>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages
          .filter((msg) => !(isLoading && msg.sender === "tutor" && msg.text.trim().length === 0))
          .map((msg) => (
          <div
            key={msg.id}
            className={cn(
              "flex flex-col gap-1.5 max-w-[90%]",
              msg.sender === "user" ? "ml-auto items-end" : "mr-auto items-start"
            )}
          >
            {/* Sender Badge */}
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground px-1">
              {msg.sender === "tutor" ? (
                <>
                  <Bot className="size-3 text-primary" />
                  <span className="font-semibold text-foreground">LearnioX AI Tutor</span>
                </>
              ) : (
                <span className="font-semibold">You</span>
              )}
              <span>•</span>
              <span>{msg.timestamp}</span>
            </div>

            {/* Bubble */}
            <div
              className={cn(
                "rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-xs",
                msg.sender === "user"
                  ? "bg-primary text-primary-foreground rounded-br-xs"
                  : "bg-card border border-border/80 text-foreground rounded-bl-xs"
              )}
            >
              <div className="whitespace-pre-wrap leading-relaxed break-words">
                {msg.sender === "tutor" ? renderFormattedText(msg.text) : msg.text}
              </div>

              {/* Citations */}
              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-border/40 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
                  <Clock className="size-3 text-primary shrink-0" />
                  {msg.citations.map((cite, cIdx) => (
                    <span key={cIdx} className="inline-flex items-center gap-1">
                      {cite}
                      {cIdx < msg.citations!.length - 1 && <span className="opacity-40">•</span>}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Suggested Followups */}
            {msg.suggested_followups && msg.suggested_followups.length > 0 && (
              <div className="mt-2 space-y-1.5 w-full">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block px-1">
                  Suggested Follow-ups:
                </span>
                <div className="flex flex-col gap-1">
                  {msg.suggested_followups.map((followup, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSendMessage(followup)}
                      className="group flex items-center justify-between gap-2 text-left px-3 py-2 rounded-lg bg-card/60 hover:bg-card border border-border/60 hover:border-primary/40 text-[11px] text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                    >
                      <span className="leading-snug whitespace-normal break-words">{followup}</span>
                      <ChevronRight className="size-3 text-muted-foreground group-hover:text-primary shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}

        {isLoading && !hasStreamingTutorText && (
          <div className="flex flex-col gap-1.5 mr-auto items-start max-w-[85%]">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground px-1">
              <Bot className="size-3 text-primary" />
              <span className="font-semibold text-foreground">LearnioX AI Tutor</span>
              <span>•</span>
              <span>Thinking...</span>
            </div>
            <div className="rounded-2xl rounded-bl-xs bg-card border border-border/80 px-4 py-3 shadow-xs flex items-center gap-2">
              <Loader2 className="size-4 animate-spin text-primary" />
              <span className="text-xs text-muted-foreground">
                Analyzing lesson context and synthesizing explanation...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Form */}
      <div className="border-t border-border/70 p-4 bg-card/40">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSendMessage()
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <input
              ref={inputRef}
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Ask any question about this lecture..."
              disabled={isLoading}
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-inner disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={!inputQuery.trim() || isLoading}
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md transition-all hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
          </button>
        </form>
        <p className="mt-2 text-center text-[10px] text-muted-foreground">
          Contextual AI Tutor answers instantly based on current lesson transcripts.
        </p>
      </div>
    </div>
  )
}
