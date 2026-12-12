export type VideoVisibility = "PUBLIC" | "ENROLLED_ONLY" | "UNLISTED" | "PRIVATE" | "SCHEDULED"

export type ProcessingStatus = "READY" | "PROCESSING" | "TRANSCRIBING" | "DRAFT"

export interface StudioLecture {
  id: string
  title: string
  description: string
  duration: string
  durationSeconds: number
  thumbnailUrl: string
  videoUrl?: string
  courseId: string
  courseTitle: string
  moduleId?: string
  moduleTitle?: string
  visibility: VideoVisibility
  status: ProcessingStatus
  createdAt: string
  viewsCount: number
  doubtsCount: number
  completionRate: number // percentage e.g. 84
  rating: number // e.g. 4.9
  hasSubtitles: boolean
  hasSandbox: boolean
  hasQuiz: boolean
}

export type LiveStreamStatus = "LIVE_NOW" | "UPCOMING" | "ENDED"

export interface StudioLiveStream {
  id: string
  title: string
  description: string
  scheduledStartTime: string
  actualStartTime?: string
  status: LiveStreamStatus
  thumbnailUrl: string
  courseId: string
  courseTitle: string
  streamKey: string
  streamUrl: string
  currentViewers: number
  peakViewers: number
  chatMessageCount: number
  latencyMode: "ULTRA_LOW" | "LOW" | "NORMAL"
  resolution: string
  bitrateKbps: number
  fps: number
  instructorName: string
}
