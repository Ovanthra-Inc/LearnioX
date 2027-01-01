"use client"

import React, { useState } from "react"
import { Crown, Plus, Loader2, Copy, Check, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface MembershipsTabProps {
  institutionId: string
  isOwnerOrAdmin: boolean
  membershipPlans: any[]
  isLoadingPlans: boolean
  createPlanMutation: any
  deletePlanMutation: any
}

export function MembershipsTab({
  institutionId,
  isOwnerOrAdmin,
  membershipPlans,
  isLoadingPlans,
  createPlanMutation,
  deletePlanMutation,
}: MembershipsTabProps) {
  const [isCreatePlanOpen, setIsCreatePlanOpen] = useState(false)
  const [newPlanName, setNewPlanName] = useState("")
  const [newPlanDescription, setNewPlanDescription] = useState("")
  const [newPlanPrice, setNewPlanPrice] = useState<number>(499)
  const [newBillingCycle, setNewBillingCycle] = useState<"MONTHLY" | "YEARLY" | "LIFETIME">("MONTHLY")
  const [copiedPlanId, setCopiedPlanId] = useState<string | null>(null)
  const [planToDelete, setPlanToDelete] = useState<{ id: string; name: string } | null>(null)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 rounded-xl border border-border/80">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Crown className="size-4 text-purple-400" />
            <span>Membership Tiers & Subscriptions</span>
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Set up recurring subscription tiers granting full access to your academy courses and community.
          </p>
        </div>
        {isOwnerOrAdmin && (
          <button
            type="button"
            onClick={() => setIsCreatePlanOpen(!isCreatePlanOpen)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-transform active:scale-95 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="size-3.5" />
            <span>{isCreatePlanOpen ? "Close Form" : "Create Plan"}</span>
          </button>
        )}
      </div>

      {/* Create Plan Drawer / Panel */}
      {isCreatePlanOpen && (
        <div className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-foreground">New Membership Tier</h4>
            <span className="text-[10px] text-muted-foreground font-mono">POST /institutions/{'{id}'}/membership-plans</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Tier Name</label>
              <input
                type="text"
                value={newPlanName}
                onChange={(e) => setNewPlanName(e.target.value)}
                placeholder="e.g. Pro Scholar / VIP Lounge"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Billing Cycle</label>
              <Select
                value={newBillingCycle}
                onValueChange={(value) => setNewBillingCycle(value as "MONTHLY" | "YEARLY" | "LIFETIME")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select billing cycle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MONTHLY">Monthly</SelectItem>
                  <SelectItem value="YEARLY">Yearly</SelectItem>
                  <SelectItem value="LIFETIME">Lifetime</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Price (₹ / $)</label>
              <input
                type="number"
                min={0}
                value={newPlanPrice}
                onChange={(e) => setNewPlanPrice(Number(e.target.value))}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono text-foreground outline-none focus:border-primary"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <label className="text-[11px] font-bold text-muted-foreground uppercase">Tier Description & Perks</label>
              <textarea
                rows={2}
                value={newPlanDescription}
                onChange={(e) => setNewPlanDescription(e.target.value)}
                placeholder="e.g. Full access to all current and future bootcamps, priority community role, and live webinars."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
            <button
              type="button"
              onClick={() => setIsCreatePlanOpen(false)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={createPlanMutation.isPending || !newPlanName.trim()}
              onClick={async () => {
                if (!newPlanName.trim()) {
                  toast.error("Please enter a tier name.")
                  return
                }
                try {
                  await createPlanMutation.mutateAsync({
                    name: newPlanName.trim(),
                    description: newPlanDescription.trim() || undefined,
                    price: Number(newPlanPrice),
                    billing_cycle: newBillingCycle,
                  })
                  toast.success(`Membership plan "${newPlanName}" created!`)
                  setNewPlanName("")
                  setNewPlanDescription("")
                  setIsCreatePlanOpen(false)
                } catch (err: any) {
                  toast.error(err?.response?.data?.message || "Failed to create membership plan")
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              {createPlanMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Crown className="size-3" />}
              <span>Save Plan</span>
            </button>
          </div>
        </div>
      )}

      {/* Membership Plans List */}
      {isLoadingPlans ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Loader2 className="size-6 animate-spin text-primary mr-2" />
          <span className="text-xs">Loading membership plans...</span>
        </div>
      ) : membershipPlans.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-12 text-center space-y-3">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-purple-500/10 text-purple-400">
            <Crown className="size-6" />
          </div>
          <h4 className="text-sm font-bold text-foreground">No membership tiers configured</h4>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Offer monthly or yearly membership access plans for students at your academy.
          </p>
          {isOwnerOrAdmin && (
            <button
              type="button"
              onClick={() => setIsCreatePlanOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Create First Membership Tier</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {membershipPlans.map((plan) => (
            <div
              key={plan.id}
              className="rounded-xl border border-border/80 bg-card p-5 space-y-4 shadow-xs hover:border-purple-500/40 transition-colors flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="size-7 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
                      <Crown className="size-4" />
                    </div>
                    <h4 className="text-sm font-black text-foreground">{plan.name}</h4>
                  </div>
                  <span className="rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                    {plan.billing_cycle}
                  </span>
                </div>

                <div>
                  <p className="text-2xl font-black text-foreground">
                    ₹{Number(plan.price).toLocaleString()}
                    <span className="text-xs font-normal text-muted-foreground ml-1">
                      / {plan.billing_cycle === "MONTHLY" ? "mo" : plan.billing_cycle === "YEARLY" ? "yr" : "one-time"}
                    </span>
                  </p>
                </div>

                {plan.description && (
                  <p className="text-xs text-muted-foreground line-clamp-3">
                    {plan.description}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-border/70 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const link = `${window.location.origin}/institution/${institutionId}?plan=${plan.id}`
                    navigator.clipboard.writeText(link)
                    setCopiedPlanId(plan.id)
                    toast.success("Shareable membership link copied!")
                    setTimeout(() => setCopiedPlanId(null), 2000)
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer"
                >
                  {copiedPlanId === plan.id ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                  <span>Copy Link</span>
                </button>

                {isOwnerOrAdmin && (
                  <button
                    type="button"
                    onClick={() => setPlanToDelete({ id: plan.id, name: plan.name })}
                    className="text-muted-foreground hover:text-destructive p-1 transition-colors cursor-pointer"
                    title="Delete Plan"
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
        open={planToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPlanToDelete(null)
        }}
        title="Delete membership plan?"
        description={
          planToDelete
            ? `Delete membership plan "${planToDelete.name}"? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete Plan"
        variant="destructive"
        isLoading={deletePlanMutation.isPending}
        onConfirm={async () => {
          if (!planToDelete) return
          try {
            await deletePlanMutation.mutateAsync(planToDelete.id)
            toast.success("Membership plan deleted")
            setPlanToDelete(null)
          } catch {
            toast.error("Could not delete membership plan")
          }
        }}
      />
    </div>
  )
}
