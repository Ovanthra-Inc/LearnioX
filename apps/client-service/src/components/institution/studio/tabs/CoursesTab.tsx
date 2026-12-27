"use client"

import React from "react"
import Link from "next/link"
import { Plus, ExternalLink, MessageSquare, Upload, Globe, Loader2 } from "lucide-react"

interface CoursesTabProps {
  courses: {
    id: string
    title: string
    level?: string
    status?: string
    total_lessons?: number | null
    enrolled_count?: number | null
  }[]
  onCreateCourse: () => void
  onAddLesson: (courseId: string) => void
  onPublishCourse: (courseId: string) => void
  onEditMaterials: (courseId: string) => void
  publishingCourseId?: string | null
}

export function CoursesTab({ courses, onCreateCourse, onAddLesson, onPublishCourse, onEditMaterials, publishingCourseId }: CoursesTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-foreground font-sans">Authored Tracks & Curricula</h3>
          <p className="text-xs text-muted-foreground">Manage course playlists, sandboxes, and student enrollments</p>
        </div>
        <button
          type="button"
          onClick={onCreateCourse}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer"
        >
          <Plus className="size-3.5" />
          <span>Create New Track</span>
        </button>
      </div>

      <div className="space-y-3">
        {courses.length === 0 && (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No courses yet. Create a track to start building your curriculum.
          </div>
        )}
        {courses.map((c) => {
          const isDraft = (c.status || "PUBLISHED").toUpperCase() === "DRAFT"
          return (
          <div
            key={c.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border border-border/80 bg-card p-4 gap-3 shadow-xs"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-foreground">{c.title}</h4>
                <span className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${isDraft ? "bg-amber-500/10 text-amber-500 border border-amber-500/20" : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"}`}>
                  {c.status || "PUBLISHED"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {c.total_lessons == null ? "Lesson count unavailable" : `${c.total_lessons} lessons`}
                {c.level ? ` • Level: ${c.level}` : ""}
                {c.enrolled_count == null ? " • Enrollment data unavailable" : ` • Enrolled: ${c.enrolled_count.toLocaleString()}`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" onClick={() => onEditMaterials(c.id)} className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold">Edit transcripts</button>
              {isDraft ? (
                <>
                  <button type="button" onClick={() => onAddLesson(c.id)} className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-secondary/80">
                    <Upload className="size-3 text-primary" /> Add video
                  </button>
                  <button type="button" onClick={() => onPublishCourse(c.id)} disabled={Boolean(publishingCourseId)} className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
                    {publishingCourseId === c.id ? <Loader2 className="size-3 animate-spin" /> : <Globe className="size-3" />}
                    {publishingCourseId === c.id ? "Publishing…" : "Publish draft"}
                  </button>
                </>
              ) : (
                <>
                  <Link href={`/courses/${c.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline px-2 py-1">
                    <span>Preview</span><ExternalLink className="size-3" />
                  </Link>
                  <Link href={`/community?course=${encodeURIComponent(c.id)}`} className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-secondary/80">
                    <MessageSquare className="size-3 text-primary" /><span>Community</span>
                  </Link>
                </>
              )}
            </div>
          </div>
          )
        })}
      </div>
    </div>
  )
}
