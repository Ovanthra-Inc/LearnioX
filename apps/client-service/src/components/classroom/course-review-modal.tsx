"use client"

import React, { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Star, Loader2, Sparkles, AlertCircle, CheckCircle2 } from "lucide-react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { apiClient, ApiResponse } from "@/lib/api"
import { useAuth } from "@/hooks/useAuth"

interface CourseReviewModalProps {
  isOpen: boolean
  onClose: () => void
  courseId: string
  courseTitle: string
}

export function CourseReviewModal({
  isOpen,
  onClose,
  courseId,
  courseTitle,
}: CourseReviewModalProps) {
  const queryClient = useQueryClient()
  const { isAuthenticated } = useAuth()

  const [rating, setRating] = useState<number>(5)
  const [hoverRating, setHoverRating] = useState<number | null>(null)
  const [title, setTitle] = useState("")
  const [comment, setComment] = useState("")

  const ratingDescriptions: Record<number, string> = {
    5: "Outstanding! Exceeded expectations",
    4: "Very good! Learned a lot",
    3: "Decent, but room for improvement",
    2: "Mediocre / Needs rework",
    1: "Poor / Did not meet expectations",
  }

  const { mutate: submitReview, isPending } = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<any, ApiResponse<any>>(
        `/courses/${courseId}/reviews`,
        {
          rating,
          title: title.trim() || undefined,
          comment: comment.trim(),
        }
      )
      return res.data
    },
    onSuccess: () => {
      toast.success("Thank you! Your course review has been submitted.")
      queryClient.invalidateQueries({ queryKey: ["course-reviews", courseId] })
      queryClient.invalidateQueries({ queryKey: ["course-detail", courseId] })
      setTitle("")
      setComment("")
      onClose()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || "Failed to submit review."
      toast.error(msg)
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!isAuthenticated) {
      toast.error("Please log in to submit a review.")
      return
    }
    if (comment.trim().length < 5) {
      toast.error("Please provide at least 5 characters in your review comment.")
      return
    }
    submitReview()
  }

  const activeDisplayRating = hoverRating !== null ? hoverRating : rating

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md bg-background border-border shadow-2xl">
        <DialogHeader className="space-y-1.5 pb-2 border-b border-border/50">
          <div className="flex items-center gap-2 text-primary font-mono text-xs uppercase tracking-wider font-bold">
            <Sparkles className="size-3.5" />
            <span>Verified Student Review</span>
          </div>
          <DialogTitle className="text-lg font-bold text-foreground">
            Rate & Review this Course
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground line-clamp-1">
            {courseTitle}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* Star Rating Picker */}
          <div className="flex flex-col items-center justify-center p-4 rounded-xl bg-card border border-border/70 space-y-2">
            <span className="text-xs text-muted-foreground font-medium">Select your rating</span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(null)}
                  className="p-1 transition-transform hover:scale-110 cursor-pointer focus:outline-none"
                >
                  <Star
                    className={`size-7 transition-colors ${
                      star <= activeDisplayRating
                        ? "fill-amber-400 text-amber-400 drop-shadow-sm"
                        : "text-muted-foreground/40 hover:text-amber-400/60"
                    }`}
                  />
                </button>
              ))}
            </div>
            <span className="text-[11px] font-semibold text-amber-500 font-mono">
              {ratingDescriptions[activeDisplayRating]}
            </span>
          </div>

          {/* Review Title */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Review Headline <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Masterclass in Kubernetes architecture and DevOps"
              maxLength={255}
              className="w-full rounded-lg border border-border bg-card px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Review Comments */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Detailed Feedback <span className="text-destructive">*</span>
            </label>
            <textarea
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What did you learn? How were the explanations, practical exercises, and pacing?"
              required
              minLength={5}
              maxLength={2000}
              className="w-full rounded-lg border border-border bg-card px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary resize-none leading-relaxed"
            />
            <div className="flex justify-between items-center text-[10px] text-muted-foreground">
              <span>Minimum 5 characters</span>
              <span>{comment.length} / 2000</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/50">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isPending}
              className="cursor-pointer text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isPending || comment.trim().length < 5}
              className="cursor-pointer text-xs font-semibold"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                  Submitting...
                </>
              ) : (
                "Submit Review"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
