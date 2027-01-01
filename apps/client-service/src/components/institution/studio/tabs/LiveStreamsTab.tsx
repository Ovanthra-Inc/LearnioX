"use client"

import React from "react"
import { Radio, Eye, ExternalLink } from "lucide-react"
import { StudioLiveStream } from "@/types/studio"
import { AppImage } from "@/components/ui/app-image"

interface LiveStreamsTabProps {
  isOwnerOrAdmin: boolean
  liveStreams: StudioLiveStream[]
  onManageStream: (stream: StudioLiveStream) => void
  onEnterControlRoom: () => void
}

export function LiveStreamsTab({
  isOwnerOrAdmin,
  liveStreams,
  onManageStream,
  onEnterControlRoom,
}: LiveStreamsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-foreground font-sans flex items-center gap-2">
            <Radio className="size-4 text-rose-500" />
            <span>Live Broadcasts & Cohort Office Hours</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Manage your real-time OBS/RTMP streaming sessions and student Q&A desks.
          </p>
        </div>

        {isOwnerOrAdmin && (
          <button
            type="button"
            onClick={onEnterControlRoom}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-transform active:scale-95 cursor-pointer"
          >
            <Radio className="size-3.5" />
            <span>Enter Live Control Room</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {liveStreams.map((st) => (
          <div
            key={st.id}
            className="rounded-2xl border border-border bg-card overflow-hidden shadow-xs space-y-3 p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="relative aspect-video w-36 rounded-xl bg-zinc-950 overflow-hidden shrink-0 border border-border">
                <AppImage src={st.thumbnailUrl} alt={st.title} fill sizes="144px" className="size-full object-cover" />
                {st.status === "LIVE_NOW" ? (
                  <span className="absolute top-2 left-2 flex items-center gap-1 bg-rose-600 text-white font-bold text-[9px] px-2 py-0.5 rounded-full uppercase shadow-md">
                    <span className="size-1.5 rounded-full bg-white animate-ping" />
                    <span>LIVE</span>
                  </span>
                ) : (
                  <span className="absolute top-2 left-2 bg-black/80 text-white font-bold text-[9px] px-2 py-0.5 rounded-full uppercase">
                    UPCOMING
                  </span>
                )}
              </div>

              <div className="space-y-1 min-w-0 flex-1">
                <h4 className="font-bold text-foreground text-xs line-clamp-2">{st.title}</h4>
                <p className="text-[11px] text-muted-foreground line-clamp-2">{st.description}</p>
                <div className="text-[10px] text-primary font-semibold">{st.courseTitle}</div>
              </div>
            </div>

            <div className="pt-2 border-t border-border flex items-center justify-between text-xs">
              <div className="flex items-center gap-3 text-muted-foreground text-[11px]">
                {st.status === "LIVE_NOW" ? (
                  <span className="text-emerald-500 font-bold flex items-center gap-1">
                    <Eye className="size-3.5" />
                    <span>{st.currentViewers} watching now</span>
                  </span>
                ) : (
                  <span>Scheduled: {st.scheduledStartTime}</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onManageStream(st)}
                className="inline-flex items-center gap-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 px-3 py-1 text-xs font-bold transition-colors cursor-pointer"
              >
                <span>Manage Stream</span>
                <ExternalLink className="size-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
