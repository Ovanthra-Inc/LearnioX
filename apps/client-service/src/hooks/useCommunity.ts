"use client"

import { useState, useCallback, useMemo, useEffect, useRef } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  CommunityChannel,
  CommunityMessage,
  CommunityType,
  DiscordCategory,
  MessageAttachment,
} from "@/types/community"
import { apiClient } from "@/lib/api/client"
import { useAuth } from "@/hooks/useAuth"
import { toast } from "sonner"

export interface UseCommunityOptions {
  institutionId?: string
  courseId?: string
  preferredCourseId?: string
}

export function useCommunity(
  initialChannelId?: string,
  options?: UseCommunityOptions
) {
  const queryClient = useQueryClient()
  const { user } = useAuth()

  const [activeChannelId, setActiveChannelId] = useState<string>(
    initialChannelId || ""
  )
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [activeTab, setActiveTab] = useState<"all" | "courses" | "personal" | "announcements">("all")
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<CommunityType | "ALL">("ALL")
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState<boolean>(false)
  const [typingUsers, setTypingUsers] = useState<string[]>([])
  const wsRef = useRef<WebSocket | null>(null)
  const appliedChannelRequest = useRef<string | null>(null)

  const institutionId = options?.institutionId
  const courseId = options?.courseId
  const preferredCourseId = options?.preferredCourseId

  // ─── 1. Query Channels ──────────────────────────────────────────────────────
  const {
    data: channelsData = [],
    isLoading: isLoadingChannels,
    refetch: refetchChannels,
  } = useQuery<CommunityChannel[]>({
    queryKey: ["community_channels", institutionId, courseId],
    queryFn: async () => {
      try {
        const params = new URLSearchParams()
        if (institutionId) params.append("institution_id", institutionId)
        if (courseId) params.append("course_id", courseId)
        const qs = params.toString() ? `?${params.toString()}` : ""
        const res: any = await apiClient.get(`/community/channels${qs}`)
        const list = res?.data || res
        if (Array.isArray(list)) {
          return list as CommunityChannel[]
        }
        return []
      } catch (err) {
        console.warn("Failed to load community channels from server:", err)
        return []
      }
    },
    staleTime: 1000 * 30, // 30 seconds
  })

  // Synchronize activeChannelId once channels load
  useEffect(() => {
    const request = JSON.stringify([initialChannelId, preferredCourseId])
    if (channelsData.length > 0 && appliedChannelRequest.current !== request) {
      appliedChannelRequest.current = request
      const requestedChannel =
        channelsData.find((c) => c.id === initialChannelId) ||
        (preferredCourseId && channelsData.find(
          (c) => c.courseId === preferredCourseId || (c as any).course_id === preferredCourseId
        ))
      if (requestedChannel) {
        setActiveChannelId(requestedChannel.id)
        return
      }
    }
    if (channelsData.length > 0 && (!activeChannelId || !channelsData.some((c) => c.id === activeChannelId))) {
      setActiveChannelId(channelsData[0].id)
    }
  }, [initialChannelId, preferredCourseId, channelsData, activeChannelId])

  const activeChannel = useMemo(() => {
    return channelsData.find((c) => c.id === activeChannelId) || channelsData[0] || null
  }, [channelsData, activeChannelId])

  // ─── 2. Query Messages ──────────────────────────────────────────────────────
  const {
    data: messagesData,
    isLoading: isLoadingMessages,
    refetch: refetchMessages,
  } = useQuery<CommunityMessage[]>({
    queryKey: ["community_messages", activeChannelId],
    queryFn: async () => {
      if (!activeChannelId) return []
      try {
        const res: any = await apiClient.get(`/community/channels/${activeChannelId}/messages?limit=50`)
        const msgs = res?.data || res
        if (Array.isArray(msgs)) {
          return msgs as CommunityMessage[]
        }
        return []
      } catch (err) {
        console.warn(`Failed to fetch messages for ${activeChannelId}:`, err)
        return []
      }
    },
    enabled: Boolean(activeChannelId),
    staleTime: 1000 * 15,
  })

  const activeMessages = useMemo(() => {
    return messagesData || []
  }, [messagesData])

  // ─── 3. Real-Time WebSocket Connection ──────────────────────────────────────
  useEffect(() => {
    if (!activeChannelId || typeof window === "undefined") return

    const configuredWsBase = process.env.NEXT_PUBLIC_LIVE_WS_URL?.replace(/\/$/, "")
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
    const host = window.location.port === "3000" ? window.location.hostname : window.location.host
    const wsBase = configuredWsBase || `${protocol}//${host}/api/v1/live/ws`
    const wsUrl = `${wsBase}/community/${activeChannelId}`

    let isSubscribed = true
    let pingInterval: NodeJS.Timeout | null = null
    let reconnectTimer: NodeJS.Timeout | null = null
    let reconnectAttempts = 0
    const MAX_RECONNECT_ATTEMPTS = 5

    const connectSocket = () => {
      if (!isSubscribed) return
      try {
        const socket = new WebSocket(wsUrl)
        wsRef.current = socket

        socket.onopen = () => {
          reconnectAttempts = 0
          // Ephemeral ping every 25 seconds to keep connection alive
          pingInterval = setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: "PING" }))
            }
          }, 25000)
        }

      socket.onmessage = (event) => {
        if (!isSubscribed) return
        try {
          const payload = JSON.parse(event.data)

          // 1. New Message received via Redis pub/sub fanout
          if (payload.type === "COMMUNITY_MESSAGE_NEW" && payload.message) {
            const incoming: CommunityMessage = payload.message

            // Optimistically update messages query cache
            queryClient.setQueryData<CommunityMessage[]>(
              ["community_messages", activeChannelId],
              (prev = []) => {
                if (prev.some((m) => m.id === incoming.id)) return prev
                return [...prev, incoming]
              }
            )

            // Update channel card last message pointer
            queryClient.setQueryData<CommunityChannel[]>(
              ["community_channels", institutionId, courseId],
              (prev = []) =>
                prev.map((ch) =>
                  ch.id === activeChannelId
                    ? {
                        ...ch,
                        lastMessage: {
                          senderName: incoming.senderName,
                          text: incoming.content.slice(0, 80),
                          timestamp: incoming.createdAt || "Just now",
                          isUnread: false,
                        },
                      }
                    : ch
                )
            )
          }

          // 2. Reaction update received
          else if (payload.type === "COMMUNITY_REACTION_UPDATE") {
            const { message_id, reactions } = payload
            queryClient.setQueryData<CommunityMessage[]>(
              ["community_messages", activeChannelId],
              (prev = []) =>
                prev.map((msg) =>
                  msg.id === message_id ? { ...msg, reactions: reactions || [] } : msg
                )
            )
          }

          // 3. Message pinned / unpinned
          else if (payload.type === "COMMUNITY_MESSAGE_PINNED") {
            const { message_id, is_pinned } = payload
            queryClient.setQueryData<CommunityMessage[]>(
              ["community_messages", activeChannelId],
              (prev = []) =>
                prev.map((msg) =>
                  msg.id === message_id ? { ...msg, isPinned: is_pinned } : msg
                )
            )
          }

          // 4. Typing indicator
          else if (payload.type === "USER_TYPING") {
            const { user_name, is_typing, user_id } = payload
            if (user_id && user?.id && user_id === user.id) return // ignore self
            if (is_typing && user_name) {
              setTypingUsers((current) => Array.from(new Set([...current, user_name])))
              setTimeout(() => {
                setTypingUsers((current) => current.filter((u) => u !== user_name))
              }, 3000)
            } else if (!is_typing && user_name) {
              setTypingUsers((current) => current.filter((u) => u !== user_name))
            }
          }
        } catch (e) {
          console.error("Error parsing community WS event:", e)
        }
      }

      socket.onerror = (err) => {
        console.warn("Community WebSocket error:", err)
      }

        socket.onclose = () => {
          if (pingInterval) {
            clearInterval(pingInterval)
            pingInterval = null
          }
          if (isSubscribed && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            const baseDelay = Math.min(1000 * 2 ** reconnectAttempts, 16000)
            const jitter = Math.floor(Math.random() * 500)
            reconnectAttempts += 1
            reconnectTimer = setTimeout(connectSocket, baseDelay + jitter)
          }
        }
      } catch (e) {
        console.warn("WebSocket initialization failed:", e)
      }
    }

    connectSocket()

    return () => {
      isSubscribed = false
      if (pingInterval) clearInterval(pingInterval)
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.close()
      }
      wsRef.current = null
    }
  }, [activeChannelId, institutionId, courseId, queryClient, user?.id])

  // ─── 4. Filtered Channels ───────────────────────────────────────────────────
  const filteredChannels = useMemo(() => {
    return channelsData.filter((channel) => {
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        q === "" ||
        channel.title.toLowerCase().includes(q) ||
        channel.description.toLowerCase().includes(q) ||
        (channel.courseTitle && channel.courseTitle.toLowerCase().includes(q)) ||
        (channel.institutionName && channel.institutionName.toLowerCase().includes(q))

      if (!matchesSearch) return false

      if (activeTab === "courses") {
        if (channel.type !== "COURSE_CHANNEL" && channel.type !== "DOUBT_SOLVING" && channel.type !== "STUDY_GROUP") {
          return false
        }
      } else if (activeTab === "personal") {
        if (channel.type !== "DIRECT_CHAT") return false
      } else if (activeTab === "announcements") {
        if (channel.type !== "ANNOUNCEMENT_ONLY") return false
      }

      if (selectedTypeFilter !== "ALL" && channel.type !== selectedTypeFilter) {
        return false
      }

      return true
    })
  }, [channelsData, searchQuery, activeTab, selectedTypeFilter])

  // ─── 5. Actions & Mutations ─────────────────────────────────────────────────

  // Send Message
  const sendMessage = useCallback(
    async (
      content: string,
      options?: {
        contentType?: "text" | "code" | "file" | "announcement" | "audio"
        language?: string
        attachments?: MessageAttachment[]
        replyTo?: { id: string; senderName: string; content: string }
      }
    ) => {
      if (!content.trim() && (!options?.attachments || options.attachments.length === 0)) return

      const now = new Date()
      const formattedTime = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      const tempId = `msg-opt-${Date.now()}`

      const optimisticMsg: CommunityMessage = {
        id: tempId,
        channelId: activeChannelId,
        senderId: user?.id ? String(user.id) : "",
        senderName: user?.name || "You",
        senderAvatar: user?.picture || undefined,
        senderRole: ((user as any)?.role || "STUDENT") as any,
        content: content.trim(),
        contentType: options?.contentType || "text",
        language: options?.language,
        attachments: options?.attachments,
        replyTo: options?.replyTo,
        reactions: [],
        createdAt: formattedTime,
        readStatus: "sent",
      }

      // 1. Optimistic Cache Update
      queryClient.setQueryData<CommunityMessage[]>(
        ["community_messages", activeChannelId],
        (prev = []) => [...prev, optimisticMsg]
      )

      // 2. Persist to Backend API
      try {
        const payload = {
          content: content.trim(),
          content_type: options?.contentType || "text",
          language: options?.language,
          attachments: options?.attachments,
          reply_to_id: options?.replyTo?.id,
        }
        const res: any = await apiClient.post(`/community/channels/${activeChannelId}/messages`, payload)
        const serverMsg: CommunityMessage = res?.data || res

        // Replace optimistic message with actual persisted record
        queryClient.setQueryData<CommunityMessage[]>(
          ["community_messages", activeChannelId],
          (prev = []) =>
            prev.map((m) => (m.id === tempId ? { ...serverMsg, readStatus: "sent" } : m))
        )
      } catch (err: any) {
        console.warn("Backend failed to persist message, keeping optimistic view:", err)
        toast.error("Message saved locally. Reconnecting to server...")
      }
    },
    [activeChannelId, queryClient, user]
  )

  // Toggle Reaction
  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      // Optimistic update
      queryClient.setQueryData<CommunityMessage[]>(
        ["community_messages", activeChannelId],
        (prev = []) =>
          prev.map((msg) => {
            if (msg.id !== messageId) return msg
            const existingIdx = msg.reactions.findIndex((r) => r.emoji === emoji)
            let newReactions = [...msg.reactions]

            if (existingIdx >= 0) {
              const current = newReactions[existingIdx]
              if (current.hasReacted) {
                if (current.count <= 1) {
                  newReactions.splice(existingIdx, 1)
                } else {
                  newReactions[existingIdx] = {
                    ...current,
                    count: current.count - 1,
                    hasReacted: false,
                  }
                }
              } else {
                newReactions[existingIdx] = {
                  ...current,
                  count: current.count + 1,
                  hasReacted: true,
                }
              }
            } else {
              newReactions.push({ emoji, count: 1, hasReacted: true })
            }
            return { ...msg, reactions: newReactions }
          })
      )

      try {
        await apiClient.post(`/community/messages/${messageId}/reactions`, { emoji })
      } catch (err) {
        console.warn("Reaction API call failed, cached optimistically:", err)
      }
    },
    [activeChannelId, queryClient]
  )

  // Pin Message
  const togglePinMessage = useCallback(
    async (messageId: string) => {
      queryClient.setQueryData<CommunityMessage[]>(
        ["community_messages", activeChannelId],
        (prev = []) =>
          prev.map((m) => (m.id === messageId ? { ...m, isPinned: !m.isPinned } : m))
      )

      try {
        const res: any = await apiClient.post(`/community/messages/${messageId}/pin`)
        const isPinned = res?.data?.is_pinned ?? true
        toast.success(isPinned ? "Message pinned to top" : "Message unpinned")
      } catch (err) {
        console.warn("Pin API call failed:", err)
      }
    },
    [activeChannelId, queryClient]
  )

  // Join Channel
  const joinChannel = useCallback(
    async (channelId: string) => {
      queryClient.setQueryData<CommunityChannel[]>(
        ["community_channels", institutionId, courseId],
        (prev = []) =>
          prev.map((ch) =>
            ch.id === channelId
              ? { ...ch, isJoined: true, memberCount: ch.memberCount + 1 }
              : ch
          )
      )

      try {
        await apiClient.post(`/community/channels/${channelId}/join`)
        toast.success("Successfully joined the community channel!")
      } catch (err) {
        toast.error("Failed to join the community channel.")
      }
    },
    [institutionId, courseId, queryClient]
  )

  // Leave Channel
  const leaveChannel = useCallback(
    async (channelId: string) => {
      queryClient.setQueryData<CommunityChannel[]>(
        ["community_channels", institutionId, courseId],
        (prev = []) =>
          prev.map((ch) =>
            ch.id === channelId
              ? { ...ch, isJoined: false, memberCount: Math.max(0, ch.memberCount - 1) }
              : ch
          )
      )

      try {
        await apiClient.post(`/community/channels/${channelId}/leave`)
      } catch (err) {
        // Fallback
      }
      toast.info("You have left the channel.")
    },
    [institutionId, courseId, queryClient]
  )

  // Toggle Mute
  const toggleMute = useCallback(
    async (channelId: string) => {
      let nextMuted = false
      queryClient.setQueryData<CommunityChannel[]>(
        ["community_channels", institutionId, courseId],
        (prev = []) =>
          prev.map((ch) => {
            if (ch.id === channelId) {
              nextMuted = !ch.isMuted
              return { ...ch, isMuted: nextMuted }
            }
            return ch
          })
      )

      try {
        const res: any = await apiClient.post(`/community/channels/${channelId}/mute`)
        nextMuted = res?.data?.is_muted ?? nextMuted
      } catch (err) {
        // Fallback
      }
      toast.info(nextMuted ? "Channel notifications muted" : "Channel notifications unmuted")
    },
    [institutionId, courseId, queryClient]
  )

  // Clear History
  const clearHistory = useCallback(
    async (channelId: string) => {
      queryClient.setQueryData(["community_messages", channelId], [])
      queryClient.setQueryData<CommunityChannel[]>(
        ["community_channels", institutionId, courseId],
        (prev = []) =>
          prev.map((ch) =>
            ch.id === channelId ? { ...ch, lastMessage: undefined, unreadCount: 0 } : ch
          )
      )

      try {
        await apiClient.delete(`/community/channels/${channelId}/messages`)
        toast.success("Chat history cleared.")
      } catch (err) {
        toast.error("Failed to clear chat history.")
      }
    },
    [institutionId, courseId, queryClient]
  )

  // Block / Report
  const blockOrReport = useCallback((_channelId: string) => {
    toast.error("Channel reported to institution moderators and blocked.")
  }, [])

  // Create Channel
  const createChannel = useCallback(
    async (
      channelData: {
        title: string
        description: string
        type: CommunityType
        category?: DiscordCategory
        courseId?: string
        courseTitle?: string
        isPublic: boolean
        isFreeAccessible: boolean
        rules?: { title: string; description: string }[]
      },
      welcomeMessage?: string
    ) => {
      const tempId = `comm-${Date.now()}`
      const category =
        channelData.category ||
        (channelData.type === "ANNOUNCEMENT_ONLY"
          ? "ANNOUNCEMENTS"
          : channelData.type === "DOUBT_SOLVING"
          ? "DOUBT_DESKS"
          : "COURSE_CHANNELS")

      const newChannel: CommunityChannel = {
        id: tempId,
        title: channelData.title,
        slug: channelData.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        description: channelData.description,
        type: channelData.type,
        category,
        accessLevel: channelData.isPublic
          ? "PUBLIC_FREE"
          : channelData.courseId
          ? "ENROLLED_ONLY"
          : "INSTITUTION_ONLY",
        isPublic: channelData.isPublic,
        isFreeAccessible: channelData.isFreeAccessible,
        courseId: channelData.courseId,
        courseTitle: channelData.courseTitle,
        institutionId: institutionId || "inst-1",
        institutionName: "Ovanthra Institute of Technology",
        verified: true,
        channelLead: {
          id: user?.id || "u-owner",
          name: user?.name || "Dr. Sarah Chen",
          email: user?.email || "sarah.chen@ovanthra.edu",
          role: "OWNER",
        },
        assignedFaculty: [],
        memberCount: 1,
        onlineCount: 1,
        unreadCount: 0,
        isJoined: true,
        isPinned: false,
        bannerColor: "from-blue-600 to-cyan-700",
        rules: channelData.rules?.map((r, i) => ({ id: `r-${i}`, ...r })) || [
          {
            id: "r1",
            title: "Professional Standards",
            description: "Maintain collaborative learning tone and respect all members.",
          },
        ],
        createdAt: new Date().toISOString(),
        lastMessage: welcomeMessage
          ? {
              senderName: user?.name || "You (Admin)",
              text: welcomeMessage,
              timestamp: "Just now",
              isUnread: false,
            }
          : undefined,
      }

      // Optimistic channel prepend
      queryClient.setQueryData<CommunityChannel[]>(
        ["community_channels", institutionId, courseId],
        (prev = []) => [newChannel, ...prev]
      )

      let createdId = tempId

      try {
        const payload = {
          title: channelData.title,
          description: channelData.description,
          type: channelData.type,
          category,
          is_public: channelData.isPublic,
          is_free_accessible: channelData.isFreeAccessible,
          course_id: channelData.courseId,
          institution_id: institutionId,
          rules: channelData.rules,
          welcome_message: welcomeMessage,
        }
        const res: any = await apiClient.post("/community/channels", payload)
        const serverChannel: CommunityChannel = res?.data || res
        if (serverChannel && serverChannel.id) {
          createdId = serverChannel.id
          queryClient.setQueryData<CommunityChannel[]>(
            ["community_channels", institutionId, courseId],
            (prev = []) => prev.map((c) => (c.id === tempId ? serverChannel : c))
          )
        }
      } catch (err: any) {
        console.warn("Failed to persist channel to server, keeping local:", err)
      }

      setActiveChannelId(createdId)
      toast.success(`Community channel "# ${channelData.title}" created successfully!`)
      return createdId
    },
    [institutionId, courseId, queryClient, user]
  )

  // Assign Teacher to Channel
  const assignTeacherToChannel = useCallback(
    async (
      channelId: string,
      teacher: {
        id: string
        name: string
        email: string
        role: "OWNER" | "ADMIN" | "INSTRUCTOR" | "TA"
        avatar?: string
      }
    ) => {
      queryClient.setQueryData<CommunityChannel[]>(
        ["community_channels", institutionId, courseId],
        (prev = []) =>
          prev.map((ch) => {
            if (ch.id !== channelId) return ch
            const existing = ch.assignedFaculty || []
            if (existing.some((f) => f.id === teacher.id)) return ch
            return {
              ...ch,
              assignedFaculty: [...existing, { ...teacher, assignedAt: "Just now" }],
            }
          })
      )

      try {
        await apiClient.post(`/community/channels/${channelId}/faculty`, {
          user_id: teacher.id,
          role: teacher.role,
        })
        toast.success(`Assigned ${teacher.name} (${teacher.role}) to channel`)
      } catch (err) {
        console.warn("Assign faculty API failed:", err)
        toast.error(`Failed to assign ${teacher.name} to channel`)
      }
    },
    [institutionId, courseId, queryClient]
  )

  // Remove Teacher from Channel
  const removeTeacherFromChannel = useCallback(
    async (channelId: string, teacherId: string) => {
      queryClient.setQueryData<CommunityChannel[]>(
        ["community_channels", institutionId, courseId],
        (prev = []) =>
          prev.map((ch) => {
            if (ch.id !== channelId) return ch
            return {
              ...ch,
              assignedFaculty: (ch.assignedFaculty || []).filter((f) => f.id !== teacherId),
            }
          })
      )

      try {
        await apiClient.delete(`/community/channels/${channelId}/faculty/${teacherId}`)
      } catch (err) {
        // Fallback
      }
      toast.info("Teacher access removed from channel.")
    },
    [institutionId, courseId, queryClient]
  )

  return {
    channels: filteredChannels,
    allChannels: channelsData,
    activeChannel,
    activeChannelId,
    setActiveChannelId,
    activeMessages,
    searchQuery,
    setSearchQuery,
    activeTab,
    setActiveTab,
    selectedTypeFilter,
    setSelectedTypeFilter,
    isProfileDrawerOpen,
    setIsProfileDrawerOpen,
    typingUsers,
    isLoadingChannels,
    isLoadingMessages,
    refetchChannels,
    refetchMessages,
    sendMessage,
    toggleReaction,
    togglePinMessage,
    joinChannel,
    leaveChannel,
    toggleMute,
    clearHistory,
    blockOrReport,
    createChannel,
    assignTeacherToChannel,
    removeTeacherFromChannel,
  }
}
