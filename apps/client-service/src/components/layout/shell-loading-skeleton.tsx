import { AppSidebar } from "@/components/app-sidebar"
import { AppTopBar } from "@/components/layout/app-top-bar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"

interface ShellLoadingSkeletonProps {
  title: string
  variant?: "feed" | "detail" | "grid" | "split"
}

export function ShellLoadingSkeleton({
  title,
  variant = "feed",
}: ShellLoadingSkeletonProps) {
  return (
    <SidebarProvider defaultOpen={true}>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground">
        <AppTopBar title={title} />
        <div
          role="status"
          aria-label={`Loading ${title}`}
          className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-16 space-y-6"
        >
          {variant === "detail" && (
            <>
              <div className="h-8 w-40 rounded-lg bg-muted animate-pulse" />
              <div className="flex flex-col lg:flex-row gap-10 items-start">
                <div className="w-full lg:w-2/3 space-y-6">
                  <div className="h-12 w-3/4 rounded-xl bg-muted animate-pulse" />
                  <div className="h-24 w-full rounded-xl bg-muted animate-pulse" />
                  <div className="h-64 w-full rounded-2xl bg-card border border-border/60 animate-pulse" />
                </div>
                <div className="w-full lg:w-1/3 h-96 rounded-2xl bg-card border border-border/60 animate-pulse" />
              </div>
            </>
          )}

          {variant === "split" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-4 xl:col-span-3 h-96 rounded-2xl bg-card border border-border/60 animate-pulse" />
              <div className="lg:col-span-8 xl:col-span-9 space-y-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-36 rounded-xl bg-card border border-border/60 animate-pulse" />
                ))}
              </div>
            </div>
          )}

          {variant === "grid" && (
            <>
              <div className="h-10 w-64 rounded-xl bg-muted animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-56 rounded-2xl bg-card border border-border/60 animate-pulse" />
                ))}
              </div>
            </>
          )}

          {variant === "feed" && (
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="h-44 rounded-2xl bg-card border border-border/60 animate-pulse" />
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-36 rounded-xl bg-card border border-border/60 animate-pulse" />
              ))}
            </div>
          )}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
