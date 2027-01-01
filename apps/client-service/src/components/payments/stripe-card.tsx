"use client"

import { useEffect, useRef, useState } from "react"
import { loadStripe } from "@stripe/stripe-js/pure"
import type { Stripe, StripeCardElement } from "@stripe/stripe-js"
import { Button } from "@/components/ui/button"

export function StripeCard({ publishableKey, secret, orderId, label, verify, busy, setBusy }: {
  publishableKey: string
  secret: string
  orderId: string
  label: string
  verify: (id: string) => Promise<void>
  busy: boolean
  setBusy: (value: boolean) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const [fields, setFields] = useState<{ stripe: Stripe; card: StripeCardElement } | null>(null)
  const [error, setError] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    let disposed = false
    let card: StripeCardElement | undefined
    loadStripe(publishableKey).then(stripe => {
      if (disposed || !container.current) return
      if (!stripe) throw new Error()
      const element = stripe.elements().create("card")
      card = element
      element.on("ready", () => {
        if (!disposed) setFields({ stripe, card: element })
      })
      element.mount(container.current)
    }).catch(() => {
      if (!disposed) setError("Unable to load Stripe. Close checkout and try again.")
    })
    return () => {
      disposed = true
      card?.destroy()
    }
  }, [publishableKey])

  async function pay() {
    if (!fields || busy || pending) return
    setBusy(true)
    setError("")
    let paid = confirmed
    try {
      if (!paid) {
        const result = await fields.stripe.confirmCardPayment(secret, {
          payment_method: { card: fields.card },
        })
        if (result.error) {
          setError(result.error.message || "Card payment failed.")
          return
        }
        if (result.paymentIntent.id !== orderId || result.paymentIntent.status !== "succeeded") {
          setPending(true)
          setError("Payment is unconfirmed. Check your purchases before trying again.")
          return
        }
        paid = true
        setConfirmed(true)
      }
      await verify(orderId)
    } catch {
      setError(paid ? "Payment received. Retry enrollment verification." : "Could not confirm payment. Check your purchases before retrying.")
    } finally {
      setBusy(false)
    }
  }

  return <>
    <div ref={container} hidden={confirmed || pending} className="rounded bg-white p-4" />
    {error && <p role="alert">{error}</p>}
    <Button disabled={!fields || busy || pending} onClick={pay}>
      {busy ? "Processing…" : confirmed ? "Retry verification" : label}
    </Button>
  </>
}
