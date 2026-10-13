"use client"

import React from "react"
import Link from "next/link"
import { Plus, ExternalLink, MessageSquare } from "lucide-react"

interface CoursesTabProps {
  courses: {
    id: string
    title: string
    level?: string
    status?: string
    total_lessons?: number
    enrolled_count?: number
  }[]
  onCreateCourse: () => void
}

export function CoursesTab({ courses, onCreateCourse }: CoursesTabProps) {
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
        {courses.map((c) => (
          <div
            key={c.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border border-border/80 bg-card p-4 gap-3 shadow-xs"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-foreground">{c.title}</h4>
                <span className="rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.2 text-[9px] font-bold">
                  {c.status || "PUBLISHED"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {c.total_lessons || 24} Lessons • Level: {c.level || "Intermediate"} • Enrolled: {(c.enrolled_count || 1200).toLocaleString()}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href={`/courses/${c.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline px-2 py-1"
              >
                <span>Preview</span>
                <ExternalLink className="size-3" />
              </Link>
              <Link
                href={`/community?channel=comm-fullstack`}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-secondary/80"
              >
                <MessageSquare className="size-3 text-primary" />
                <span>Community</span>
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
