import { Suspense } from "react"
import Image from "next/image"
import Link from "next/link"
import { LoginForm } from "@/components/login-form"
import { BrandLogo } from "@/components/layout/brand-logo"

export default function RegisterPage() {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <div className="flex justify-center gap-2 md:justify-start">
          <Link href="/" className="flex items-center font-bold text-foreground group">
            <BrandLogo size="sm" />
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xs">
            <Suspense fallback={<div className="h-64 flex items-center justify-center text-xs text-muted-foreground">Loading...</div>}>
              <LoginForm initialMode="signup" />
            </Suspense>
          </div>
        </div>
      </div>
      <div className="relative hidden bg-muted lg:block">
        <Image
          src="/placeholder.svg"
          alt="LearnioX Academy"
          fill
          priority
          className="object-cover dark:brightness-[0.2] dark:grayscale"
        />
      </div>
    </div>
  )
}
