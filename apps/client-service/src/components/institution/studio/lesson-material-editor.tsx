"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useCourseStructure } from "@/hooks/useCourses"
import { apiClient } from "@/lib/api"
import { toast } from "sonner"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

export function LessonMaterialEditor({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const { data, isLoading, isError, refetch } = useCourseStructure(courseId)
  const queryClient = useQueryClient()
  const [lessonId, setLessonId] = useState("")
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const lessons = data?.modules.flatMap((module) => module.lessons).filter(
    (lesson) => lesson.content && ["VIDEO", "PDF"].includes(lesson.lesson_type)
  ) || []
  const selected = lessons.find((lesson) => lesson.id === lessonId)

  async function save() {
    if (!selected?.content) return
    setSaving(true)
    try {
      await apiClient.patch(`/lessons/${selected.id}/material`, {
        text_content: text.trim() || null,
      })
      await queryClient.invalidateQueries({ queryKey: ["course-structure", courseId] })
      toast.success("Lesson material saved.")
    } catch {
      toast.error("Could not save lesson material. Your edits are still here.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="material-editor-title" className="w-full max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 id="material-editor-title" className="font-bold">Lesson transcripts and notes</h3>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        <p className="text-sm text-muted-foreground">Add the lesson transcript or notes used by the tutor. Include timestamps such as [03:15] only when they match the video.</p>
        {isLoading ? <p>Loading lessons…</p> : isError ? (
          <button type="button" onClick={() => void refetch()}>Retry loading lessons</button>
        ) : lessons.length === 0 ? <p>No video or PDF lessons with content are available yet.</p> : (
          <>
            <div className="block text-sm space-y-1">
              <span className="block">Lesson</span>
              <Select
                value={lessonId || undefined}
                disabled={saving}
                onValueChange={(id) => {
                  setLessonId(id)
                  setText(lessons.find((lesson) => lesson.id === id)?.content?.text_content || "")
                }}
              >
                <SelectTrigger className="w-full rounded">
                  <SelectValue placeholder="Choose a lesson" />
                </SelectTrigger>
                <SelectContent>
                  {lessons.map((lesson) => (
                    <SelectItem key={lesson.id} value={lesson.id}>
                      {lesson.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selected && <>
              <label className="block text-sm">Transcript or notes
                <textarea className="mt-1 w-full rounded border border-border bg-background p-2" rows={10} maxLength={200000} value={text} onChange={(event) => setText(event.target.value)} />
              </label>
              <button type="button" disabled={saving} onClick={() => void save()} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : "Save material"}</button>
            </>}
          </>
        )}
      </div>
    </div>
  )
}
