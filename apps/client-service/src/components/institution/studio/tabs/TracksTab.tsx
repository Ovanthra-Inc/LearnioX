"use client"

import React, { useState } from "react"
import { Layers, Plus, Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

interface TracksTabProps {
  institution: { id: string; name: string }
  isOwnerOrAdmin: boolean
  studioTracks: any[]
  isLoadingTracks: boolean
  createTrackMutation: any
  deleteTrackMutation: any
}

export function TracksTab({
  institution,
  isOwnerOrAdmin,
  studioTracks,
  isLoadingTracks,
  createTrackMutation,
  deleteTrackMutation,
}: TracksTabProps) {
  const [isCreateTrackOpen, setIsCreateTrackOpen] = useState(false)
  const [newTrackName, setNewTrackName] = useState("")
  const [newTrackDescription, setNewTrackDescription] = useState("")
  const [newTrackIcon, setNewTrackIcon] = useState("Layers")
  const [newTrackColor, setNewTrackColor] = useState("blue")

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-3">
        <div>
          <h3 className="text-sm font-black tracking-tight text-foreground font-sans flex items-center gap-2">
            <Layers className="size-4 text-cyan-400" />
            <span>Custom Curriculum Tracks & Taxonomy</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Define specialized subjects, learning paths, and departments tailored to your organization.
          </p>
        </div>

        {isOwnerOrAdmin && (
          <button
            type="button"
            onClick={() => setIsCreateTrackOpen(!isCreateTrackOpen)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="size-3.5" />
            <span>{isCreateTrackOpen ? "Close Form" : "Create Custom Track"}</span>
          </button>
        )}
      </div>

      {/* Create Track Panel */}
      {isCreateTrackOpen && (
        <div className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-foreground">New Academy Specialization Track</h4>
            <span className="text-[10px] text-muted-foreground font-mono">POST /api/v1/categories (institution-scoped)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Track Title</label>
              <input
                type="text"
                value={newTrackName}
                onChange={(e) => setNewTrackName(e.target.value)}
                placeholder="e.g. Clinical Cardiology / Corporate Finance"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Icon Visual</label>
              <select
                value={newTrackIcon}
                onChange={(e) => setNewTrackIcon(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
              >
                <option value="Layers">Layers (Architecture / Full-Stack)</option>
                <option value="Sparkles">Sparkles (AI / Innovation)</option>
                <option value="Cpu">Cpu (Cloud / Systems)</option>
                <option value="Shield">Shield (Security / Compliance)</option>
                <option value="Atom">Atom (Science / Quantum / Research)</option>
                <option value="BookOpen">BookOpen (Theory / Humanities)</option>
                <option value="Compass">Compass (Algorithms / Strategy)</option>
                <option value="GraduationCap">GraduationCap (Core Academy)</option>
                <option value="Building2">Building2 (Business / Enterprise)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Color Accent</label>
              <select
                value={newTrackColor}
                onChange={(e) => setNewTrackColor(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
              >
                <option value="blue">Electric Blue</option>
                <option value="purple">Royal Purple</option>
                <option value="emerald">Emerald Green</option>
                <option value="rose">Crimson Rose</option>
                <option value="cyan">Neon Cyan</option>
                <option value="amber">Warm Amber</option>
                <option value="indigo">Deep Indigo</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Curriculum Description & Milestone Focus</label>
              <textarea
                rows={2}
                value={newTrackDescription}
                onChange={(e) => setNewTrackDescription(e.target.value)}
                placeholder="e.g. Diagnostic pathology, clinical patient cases, and intensive residency preparation."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
            <button
              type="button"
              onClick={() => setIsCreateTrackOpen(false)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={createTrackMutation.isPending || !newTrackName.trim()}
              onClick={async () => {
                if (!newTrackName.trim()) {
                  toast.error("Please enter a track name.")
                  return
                }
                try {
                  await createTrackMutation.mutateAsync({
                    name: newTrackName.trim(),
                    description: newTrackDescription.trim() || undefined,
                    icon_name: newTrackIcon,
                    color_token: newTrackColor,
                    institution_id: institution.id,
                  })
                  toast.success(`Custom track "${newTrackName}" created!`)
                  setNewTrackName("")
                  setNewTrackDescription("")
                  setIsCreateTrackOpen(false)
                } catch (err: any) {
                  toast.error(err?.response?.data?.message || "Failed to create custom track")
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              {createTrackMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Layers className="size-3" />}
              <span>Save Track</span>
            </button>
          </div>
        </div>
      )}

      {/* List of Tracks */}
      {isLoadingTracks ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : studioTracks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 p-8 text-center space-y-2">
          <Layers className="size-8 mx-auto text-muted-foreground/50" />
          <p className="text-xs font-bold text-foreground">No custom curriculum tracks configured yet</p>
          <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
            Create custom tracks to categorize your academy's courses and give your learners tailored learning paths.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {studioTracks.map((track) => {
            const isCustom = Boolean(track.institution_id)
            return (
              <div
                key={track.id}
                className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-xs relative flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
                        <Layers className="size-3.5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-foreground">{track.name}</h4>
                        <span className="text-[10px] text-muted-foreground font-mono">/{track.slug}</span>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[9px] font-bold uppercase",
                        isCustom
                          ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
                          : "bg-secondary text-muted-foreground border border-border"
                      )}
                    >
                      {isCustom ? "Academy Track" : "Global Track"}
                    </span>
                  </div>

                  <p className="text-[11px] text-muted-foreground line-clamp-2 mt-2 leading-relaxed">
                    {track.description || "Certified syllabus and hands-on modules."}
                  </p>
                </div>

                <div className="pt-2 border-t border-border/70 flex items-center justify-between text-xs">
                  <span className="text-[10px] text-muted-foreground">
                    Icon: <strong>{track.icon_name || "Layers"}</strong> • Accent: <strong>{track.color_token || "blue"}</strong>
                  </span>

                  {isCustom && isOwnerOrAdmin && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (confirm(`Delete custom track "${track.name}"?`)) {
                          await deleteTrackMutation.mutateAsync(track.id)
                          toast.success("Track deleted")
                        }
                      }}
                      className="text-muted-foreground hover:text-destructive p-1 transition-colors cursor-pointer"
                      title="Delete Custom Track"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
