"use client"

import React from "react"
import Link from "next/link"
import {
  Search,
  SlidersHorizontal,
  Video,
  Upload,
  Sparkles,
  Edit,
  BarChart3,
  MessageSquare,
  Play,
  Trash2,
  Globe,
  Lock,
  Calendar,
  AlertCircle,
} from "lucide-react"
import { StudioLecture } from "@/types/studio"
import { AppImage } from "@/components/ui/app-image"
import { toast } from "sonner"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

export interface ColumnSettings {
  visibility: boolean
  courseTrack: boolean
  date: boolean
  views: boolean
  doubts: boolean
  completion: boolean
  rating: boolean
}

export const DEFAULT_COLUMNS: ColumnSettings = {
  visibility: true,
  courseTrack: true,
  date: true,
  views: true,
  doubts: true,
  completion: true,
  rating: true,
}

interface LecturesTabProps {
  institutionId: string
  searchQuery: string
  setSearchQuery: (q: string) => void
  visibilityFilter: string
  setVisibilityFilter: (v: string) => void
  visibleColumns: ColumnSettings
  toggleColumn: (key: keyof ColumnSettings) => void
  showColumnMenu: boolean
  setShowColumnMenu: (show: boolean) => void
  filteredLectures: StudioLecture[]
  isLoadingLectures: boolean
  onOpenUploadModal: () => void
  onOpenSetupAgent: () => void
  onDeleteLecture: (id: string) => void
}

export function LecturesTab({
  institutionId,
  searchQuery,
  setSearchQuery,
  visibilityFilter,
  setVisibilityFilter,
  visibleColumns,
  toggleColumn,
  showColumnMenu,
  setShowColumnMenu,
  filteredLectures,
  isLoadingLectures,
  onOpenUploadModal,
  onOpenSetupAgent,
  onDeleteLecture,
}: LecturesTabProps) {
  return (
    <div className="space-y-4">
      {/* Search & Visibility Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border/80 text-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter lectures by title or topic..."
            className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary font-sans"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground font-semibold">Visibility:</span>
          <Select value={visibilityFilter} onValueChange={setVisibilityFilter}>
            <SelectTrigger className="h-8 w-40 rounded-lg font-sans">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Visibilities</SelectItem>
              <SelectItem value="PUBLIC">Public &amp; Free</SelectItem>
              <SelectItem value="ENROLLED_ONLY">Enrolled Only</SelectItem>
              <SelectItem value="SCHEDULED">Scheduled</SelectItem>
              <SelectItem value="DRAFT">Draft</SelectItem>
            </SelectContent>
          </Select>

          {/* Column Visibility Customizer */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnMenu(!showColumnMenu)}
              className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground hover:bg-secondary/60 flex items-center gap-1.5 cursor-pointer font-sans"
              title="Customize table columns"
            >
              <SlidersHorizontal className="size-3.5 text-muted-foreground" />
              <span className="hidden sm:inline">Columns</span>
              <span className="text-[10px] text-muted-foreground">▾</span>
            </button>
            {showColumnMenu && (
              <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border border-border bg-card p-2 shadow-2xl z-30 space-y-1 animate-in fade-in-0 duration-150">
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50 mb-1">
                  Customize Columns
                </div>
                {[
                  { key: "visibility", label: "Visibility" },
                  { key: "courseTrack", label: "Course Track" },
                  { key: "date", label: "Date" },
                  { key: "views", label: "Views" },
                  { key: "doubts", label: "Doubts" },
                  { key: "completion", label: "Completion Rate" },
                  { key: "rating", label: "Rating" },
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 px-2 py-1 rounded text-xs hover:bg-secondary/60 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={visibleColumns[key as keyof ColumnSettings]}
                      onChange={() => toggleColumn(key as keyof ColumnSettings)}
                      className="rounded border-border size-3.5 text-primary focus:ring-primary"
                    />
                    <span className="text-foreground">{label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* YouTube Studio Content Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            {/* Table Header */}
            <thead>
              <tr className="border-b border-border/80 bg-secondary/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4 min-w-[320px]">Video / Lecture</th>
                {visibleColumns.visibility && <th className="py-3 px-3 min-w-[120px]">Visibility</th>}
                {visibleColumns.courseTrack && <th className="py-3 px-3 min-w-[200px]">Course Track</th>}
                {visibleColumns.date && <th className="py-3 px-3 min-w-[100px]">Date</th>}
                {visibleColumns.views && <th className="py-3 px-3 min-w-[90px] text-right">Views</th>}
                {visibleColumns.doubts && <th className="py-3 px-3 min-w-[90px] text-right">Doubts</th>}
                {visibleColumns.completion && <th className="py-3 px-3 min-w-[90px] text-right">Completion</th>}
                {visibleColumns.rating && <th className="py-3 px-4 min-w-[80px] text-right">Rating</th>}
              </tr>
            </thead>

            {/* Table Body */}
            <tbody className="divide-y divide-border/60">
              {isLoadingLectures ? (
                // Loading skeleton rows
                [...Array(3)].map((_, i) => (
                  <tr key={`skeleton-${i}`} className="animate-pulse">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3.5">
                        <div className="aspect-video w-28 rounded-lg bg-secondary/80 shrink-0" />
                        <div className="space-y-2 flex-1">
                          <div className="h-3 bg-secondary/80 rounded w-3/4" />
                          <div className="h-2.5 bg-secondary/60 rounded w-1/2" />
                        </div>
                      </div>
                    </td>
                    {Object.values(visibleColumns).filter(Boolean).map((_, j) => (
                      <td key={j} className="py-3 px-3">
                        <div className="h-3 bg-secondary/60 rounded w-full max-w-[80px] ml-auto" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filteredLectures.length === 0 ? (
                // Empty state
                <tr>
                  <td colSpan={1 + Object.values(visibleColumns).filter(Boolean).length} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-4 text-muted-foreground">
                      <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary/60 border border-border">
                        <Video className="size-7 text-muted-foreground/60" />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-foreground">
                          {searchQuery ? "No lectures match your search" : "No lectures yet"}
                        </p>
                        <p className="text-xs mt-1 max-w-xs mx-auto">
                          {searchQuery
                            ? "Try a different search term or clear the filter."
                            : "Upload your first video lecture or use the AI Setup Agent to create a complete course automatically."}
                        </p>
                      </div>
                      {!searchQuery && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={onOpenUploadModal}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
                          >
                            <Upload className="size-3.5" />
                            Upload Lecture
                          </button>
                          <button
                            type="button"
                            onClick={onOpenSetupAgent}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600/20 border border-purple-500/30 px-3 py-1.5 text-xs font-bold text-purple-400 hover:bg-purple-600/30 transition-colors cursor-pointer"
                          >
                            <Sparkles className="size-3.5" />
                            AI Setup Agent
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredLectures.map((lec) => (
                  <tr
                    key={lec.id}
                    className="hover:bg-sidebar-accent/50 transition-colors group"
                  >
                    {/* Column 1: Thumbnail & Title + Hover Action Bar */}
                    <td className="py-3 px-4">
                      <div className="flex items-start gap-3.5">
                        {/* Video Thumbnail with duration */}
                        <div className="relative aspect-video w-28 sm:w-32 rounded-lg bg-secondary overflow-hidden shrink-0 border border-border shadow-2xs">
                          <AppImage
                            src={lec.thumbnailUrl}
                            alt={lec.title}
                            fill
                            sizes="128px"
                            className="size-full object-cover"
                          />
                          <span className="absolute bottom-1 right-1 bg-black/80 text-white font-mono text-[9px] font-bold px-1.5 py-0.2 rounded">
                            {lec.duration}
                          </span>
                        </div>

                        {/* Title, Description & Hover Action Icons */}
                        <div className="grid leading-tight min-w-0 space-y-1">
                          <span className="font-bold text-foreground text-xs line-clamp-1 group-hover:text-primary transition-colors">
                            {lec.title}
                          </span>
                          <p className="text-[11px] text-muted-foreground line-clamp-1 leading-snug">
                            {lec.description}
                          </p>

                          {/* YouTube Studio Hover Action Icons */}
                          <div className="flex items-center gap-2 pt-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              title="Edit Details"
                              onClick={() => toast.info(`Editing details for ${lec.title}`)}
                              className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                            >
                              <Edit className="size-3.5" />
                            </button>
                            <Link
                              href={`/institution/${institutionId}?tab=analytics`}
                              title="View Lecture Analytics & Funnel"
                              className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors"
                            >
                              <BarChart3 className="size-3.5" />
                            </Link>

                            <Link
                              href={`/community?course=${encodeURIComponent(lec.courseId)}`}
                              title="View Doubts & Discussion"
                              className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors"
                            >
                              <MessageSquare className="size-3.5" />
                            </Link>
                            <Link
                              href={`/courses/${lec.courseId}/learn`}
                              target="_blank"
                              title="Preview on Student Video Player"
                              className="p-1 rounded-md bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors"
                            >
                              <Play className="size-3.5 fill-current" />
                            </Link>
                            <button
                              type="button"
                              title="Delete Lecture"
                              onClick={() => onDeleteLecture(lec.id)}
                              className="p-1 rounded-md bg-secondary hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Column 2: Visibility */}
                    {visibleColumns.visibility && (
                      <td className="py-3 px-3">
                        {lec.visibility === "PUBLIC" && (
                          <span className="inline-flex items-center gap-1 text-emerald-500 font-bold text-[11px]">
                            <Globe className="size-3" />
                            <span>Public</span>
                          </span>
                        )}
                        {lec.visibility === "ENROLLED_ONLY" && (
                          <span className="inline-flex items-center gap-1 text-primary font-bold text-[11px]">
                            <Lock className="size-3" />
                            <span>Enrolled</span>
                          </span>
                        )}
                        {lec.visibility === "SCHEDULED" && (
                          <span className="inline-flex items-center gap-1 text-amber-500 font-bold text-[11px]">
                            <Calendar className="size-3" />
                            <span>Scheduled</span>
                          </span>
                        )}
                        {lec.visibility === "PRIVATE" && (
                          <span className="inline-flex items-center gap-1 text-muted-foreground font-bold text-[11px]">
                            <AlertCircle className="size-3" />
                            <span>Private</span>
                          </span>
                        )}
                      </td>
                    )}

                    {/* Column 3: Course Curriculum */}
                    {visibleColumns.courseTrack && (
                      <td className="py-3 px-3">
                        <div className="grid leading-tight">
                          <span className="font-semibold text-foreground text-[11px] truncate max-w-[180px]">
                            {lec.courseTitle}
                          </span>
                          <span className="text-[10px] text-muted-foreground truncate max-w-[180px]">
                            {lec.moduleTitle}
                          </span>
                        </div>
                      </td>
                    )}

                    {/* Column 4: Date */}
                    {visibleColumns.date && (
                      <td className="py-3 px-3 text-muted-foreground text-[11px]">
                        {lec.createdAt}
                      </td>
                    )}

                    {/* Column 5: Views */}
                    {visibleColumns.views && (
                      <td className="py-3 px-3 text-right font-bold text-foreground">
                        {lec.viewsCount.toLocaleString()}
                      </td>
                    )}

                    {/* Column 6: Doubts */}
                    {visibleColumns.doubts && (
                      <td className="py-3 px-3 text-right">
                        <Link
                          href="/community"
                          className="font-bold text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <span>{lec.doubtsCount}</span>
                        </Link>
                      </td>
                    )}

                    {/* Column 7: Completion Rate */}
                    {visibleColumns.completion && (
                      <td className="py-3 px-3 text-right font-bold text-foreground">
                        {lec.completionRate}%
                      </td>
                    )}

                    {/* Column 8: Rating */}
                    {visibleColumns.rating && (
                      <td className="py-3 px-4 text-right font-bold text-amber-400">
                        {lec.rating} ★
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
