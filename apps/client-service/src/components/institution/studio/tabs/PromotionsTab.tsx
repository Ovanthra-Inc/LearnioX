"use client"

import React, { useState } from "react"
import { Tag, Plus, Loader2, Copy, Check, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface PromotionsTabProps {
  institutionId: string
  isOwnerOrAdmin: boolean
  coupons: any[]
  isLoadingCoupons: boolean
  createCouponMutation: any
  deleteCouponMutation: any
}

export function PromotionsTab({
  institutionId,
  isOwnerOrAdmin,
  coupons,
  isLoadingCoupons,
  createCouponMutation,
  deleteCouponMutation,
}: PromotionsTabProps) {
  const [isCreateCouponOpen, setIsCreateCouponOpen] = useState(false)
  const [newCouponCode, setNewCouponCode] = useState("")
  const [newDiscountType, setNewDiscountType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE")
  const [newDiscountValue, setNewDiscountValue] = useState<number>(20)
  const [newMaxUsage, setNewMaxUsage] = useState<number>(0)
  const [newExpiresAt, setNewExpiresAt] = useState<string>("")
  const [copiedCouponId, setCopiedCouponId] = useState<string | null>(null)
  const [couponToDelete, setCouponToDelete] = useState<{ id: string; code: string } | null>(null)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 rounded-xl border border-border/80">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Tag className="size-4 text-amber-500" />
            <span>Discount Coupons & Promotions</span>
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Issue promo codes, launch discounts, and special pricing for your learners.
          </p>
        </div>
        {isOwnerOrAdmin && (
          <button
            type="button"
            onClick={() => setIsCreateCouponOpen(!isCreateCouponOpen)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="size-3.5" />
            <span>{isCreateCouponOpen ? "Close Form" : "Create Coupon"}</span>
          </button>
        )}
      </div>

      {/* Create Coupon Drawer / Panel */}
      {isCreateCouponOpen && (
        <div className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-foreground">New Discount Coupon</h4>
            <span className="text-[10px] text-muted-foreground font-mono">POST /coupons</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Coupon Code</label>
              <input
                type="text"
                value={newCouponCode}
                onChange={(e) => setNewCouponCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
                placeholder="e.g. LAUNCH50"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono font-bold uppercase text-foreground outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Discount Type</label>
              <Select
                value={newDiscountType}
                onValueChange={(value) => setNewDiscountType(value as "PERCENTAGE" | "FIXED")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select discount type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENTAGE">Percentage (%)</SelectItem>
                  <SelectItem value="FIXED">Fixed Amount (₹ / $)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">
                Discount Value {newDiscountType === "PERCENTAGE" ? "(%)" : "(₹)"}
              </label>
              <input
                type="number"
                min={1}
                max={newDiscountType === "PERCENTAGE" ? 100 : 99999}
                value={newDiscountValue}
                onChange={(e) => setNewDiscountValue(Number(e.target.value))}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono text-foreground outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Max Uses (0 = Unlimited)</label>
              <input
                type="number"
                min={0}
                value={newMaxUsage}
                onChange={(e) => setNewMaxUsage(Number(e.target.value))}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono text-foreground outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
            <button
              type="button"
              onClick={() => setIsCreateCouponOpen(false)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={createCouponMutation.isPending || !newCouponCode.trim()}
              onClick={async () => {
                if (!newCouponCode.trim()) {
                  toast.error("Please enter a valid coupon code.")
                  return
                }
                try {
                  await createCouponMutation.mutateAsync({
                    code: newCouponCode.trim(),
                    discount_type: newDiscountType,
                    discount_value: Number(newDiscountValue),
                    max_usage: Number(newMaxUsage),
                    expires_at: newExpiresAt ? new Date(newExpiresAt).toISOString() : null,
                  })
                  toast.success(`Coupon ${newCouponCode} created successfully!`)
                  setNewCouponCode("")
                  setIsCreateCouponOpen(false)
                } catch (err: any) {
                  toast.error(err?.response?.data?.message || "Failed to create coupon")
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              {createCouponMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Tag className="size-3" />}
              <span>Save Coupon</span>
            </button>
          </div>
        </div>
      )}

      {/* Coupons List */}
      {isLoadingCoupons ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Loader2 className="size-6 animate-spin text-primary mr-2" />
          <span className="text-xs">Loading coupons...</span>
        </div>
      ) : coupons.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-12 text-center space-y-3">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
            <Tag className="size-6" />
          </div>
          <h4 className="text-sm font-bold text-foreground">No active coupons</h4>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Drive more enrollments by creating your first discount code or seasonal campaign.
          </p>
          {isOwnerOrAdmin && (
            <button
              type="button"
              onClick={() => setIsCreateCouponOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Create First Coupon</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {coupons.map((coupon) => (
            <div
              key={coupon.id}
              className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-xs hover:border-border transition-colors relative"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 border border-amber-500/30 text-xs font-mono font-black tracking-wider">
                      {coupon.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(coupon.code)
                        setCopiedCouponId(coupon.id)
                        toast.success(`Coupon code ${coupon.code} copied!`)
                        setTimeout(() => setCopiedCouponId(null), 2000)
                      }}
                      className="p-1 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      title="Copy Code"
                    >
                      {copiedCouponId === coupon.id ? (
                        <Check className="size-3 text-emerald-400" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </button>
                  </div>
                  <p className="text-base font-black text-foreground">
                    {coupon.discount_type === "PERCENTAGE"
                      ? `${coupon.discount_value}% OFF`
                      : `₹${coupon.discount_value} OFF`}
                  </p>
                </div>

                <span
                  className={cn(
                    "rounded px-2 py-0.5 text-[9px] font-bold border",
                    coupon.is_active
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                      : "bg-muted text-muted-foreground border-border"
                  )}
                >
                  {coupon.is_active ? "ACTIVE" : "EXPIRED"}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border/70">
                <span>
                  Uses: <strong className="text-foreground">{coupon.used_count}</strong> / {coupon.max_usage > 0 ? coupon.max_usage : "∞"}
                </span>
                {isOwnerOrAdmin && (
                  <button
                    type="button"
                    onClick={() => setCouponToDelete({ id: coupon.id, code: coupon.code })}
                    className="text-muted-foreground hover:text-destructive p-1 transition-colors cursor-pointer"
                    title="Delete Coupon"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={couponToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setCouponToDelete(null)
        }}
        title="Delete coupon?"
        description={
          couponToDelete
            ? `Delete coupon "${couponToDelete.code}"? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete Coupon"
        variant="destructive"
        isLoading={deleteCouponMutation.isPending}
        onConfirm={async () => {
          if (!couponToDelete) return
          try {
            await deleteCouponMutation.mutateAsync(couponToDelete.id)
            toast.success("Coupon deleted")
            setCouponToDelete(null)
          } catch {
            toast.error("Could not delete coupon")
          }
        }}
      />
    </div>
  )
}
