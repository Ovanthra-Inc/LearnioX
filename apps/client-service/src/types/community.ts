export type CommunityType =
  | "COURSE_CHANNEL"      // Course-specific discussion & announcements
  | "ANNOUNCEMENT_ONLY"   // Broadcast-only channel by instructors/institution
  | "STUDY_GROUP"         // Collaborative study & project group
  | "DOUBT_SOLVING"       // Q&A / Office hours with TAs & Mentors
  | "GENERAL_LOUNGE"      // Open campus / institution social lounge
  | "DIRECT_CHAT"         // 1-on-1 personal or mentor chat

export type AccessLevel =
  | "PUBLIC_FREE"         // Open to everyone including external free students
  | "ENROLLED_ONLY"       // Restricted to students enrolled in the specific course
  | "INSTITUTION_ONLY"    // Restricted to verified members of the institution
  | "INVITE_ONLY"         // Private invite link only

export type MemberRole = "INSTITUTION_ADMIN" | "INSTRUCTOR" | "TA" | "STUDENT" | "GUEST"

export interface CommunityMember {
  id: string
  name: string
  avatar?: string
  role: MemberRole
  isOnline: boolean
  lastSeen?: string
  title?: string
}

export interface CommunityReaction {
  emoji: string
  count: number
  hasReacted?: boolean
  users?: string[]
}

export interface MessageAttachment {
  id: string
  type: "file" | "image" | "code" | "link" | "audio"
  title: string
  url: string
  size?: string
  extension?: string
}

export interface CommunityMessage {
  id: string
  channelId: string
  senderId: string
  senderName: string
  senderAvatar?: string
  senderRole: MemberRole
  content: string
  contentType: "text" | "code" | "file" | "announcement" | "audio"
  language?: string // For code snippets e.g. "typescript", "python"
  attachments?: MessageAttachment[]
  replyTo?: {
    id: string
    senderName: string
    content: string
  }
  reactions: CommunityReaction[]
  createdAt: string
  isPinned?: boolean
  isEdited?: boolean
  readStatus?: "sent" | "delivered" | "read"
}

export interface CommunityRule {
  id: string
  title: string
  description: string
}

export type DiscordCategory =
  | "ANNOUNCEMENTS"
  | "COURSE_CHANNELS"
  | "DOUBT_DESKS"
  | "FACULTY_ONLY"
  | "VOICE_ROOMS"

export interface FacultyAssignee {
  id: string
  name: string
  email: string
  role: "OWNER" | "ADMIN" | "INSTRUCTOR" | "TA"
  avatar?: string
  assignedAt?: string
}

export interface CommunityChannel {
  id: string
  title: string
  slug: string
  description: string
  type: CommunityType
  accessLevel: AccessLevel
  category: DiscordCategory
  isPublic: boolean
  isFreeAccessible: boolean
  isVoice?: boolean
  
  // Associated Course / Institution
  courseId?: string
  courseTitle?: string
  courseSlug?: string
  courseLevel?: string
  institutionId?: string
  institutionName?: string

  avatar?: string
  bannerColor?: string
  verified?: boolean

  channelLead?: FacultyAssignee
  assignedFaculty?: FacultyAssignee[]

  memberCount: number
  onlineCount: number
  unreadCount: number
  
  lastMessage?: {
    senderName: string
    text: string
    timestamp: string
    isUnread?: boolean
  }

  pinnedMessage?: CommunityMessage
  rules?: CommunityRule[]
  
  isPinned?: boolean
  isJoined?: boolean
  isMuted?: boolean
  createdAt: string
}

export const COMMUNITY_TYPE_CONFIG: Record<
  CommunityType,
  { label: string; badgeColor: string; iconBg: string; description: string }
> = {
  COURSE_CHANNEL: {
    label: "Course Channel",
    badgeColor: "bg-blue-500/10 text-blue-400 border-blue-500/20",
    iconBg: "from-blue-600/20 to-indigo-600/20",
    description: "Official course discussion and class group",
  },
  ANNOUNCEMENT_ONLY: {
    label: "Broadcast Only",
    badgeColor: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    iconBg: "from-amber-600/20 to-orange-600/20",
    description: "Important institution & instructor broadcasts",
  },
  STUDY_GROUP: {
    label: "Study Group",
    badgeColor: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    iconBg: "from-emerald-600/20 to-teal-600/20",
    description: "Collaborative peer learning and project cohorts",
  },
  DOUBT_SOLVING: {
    label: "Doubt Solving",
    badgeColor: "bg-purple-500/10 text-purple-400 border-purple-500/20",
    iconBg: "from-purple-600/20 to-fuchsia-600/20",
    description: "Dedicated TA help, debugging & Q&A desk",
  },
  GENERAL_LOUNGE: {
    label: "Campus Lounge",
    badgeColor: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
    iconBg: "from-cyan-600/20 to-blue-600/20",
    description: "Open community social lounge and networking",
  },
  DIRECT_CHAT: {
    label: "Direct Message",
    badgeColor: "bg-zinc-500/10 text-zinc-400 border-zinc-500/20",
    iconBg: "from-zinc-600/20 to-neutral-600/20",
    description: "1-on-1 direct mentor or peer conversation",
  },
}
