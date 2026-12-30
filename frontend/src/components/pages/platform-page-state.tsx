import { Navigate, useRouter, useRouterState, type ErrorComponentProps } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { LoadingLayout, SkeletonCards, SkeletonRows } from "@/components/loading-layout"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api"
import { signInPath } from "@/lib/session"
import { WorkspaceTabs } from "@/components/workspace-tabs"
import { parentPages, workspacePage } from "@/config/menu"

export function PlatformTabs({ page, actions, tabsOnly }: { page: string; actions?: ReactNode; tabsOnly?: boolean }) {
  return <WorkspaceTabs label={page === "Overview" ? "Platform overview" : page} navigationLabel="Platform" pages={parentPages} tabsOnly={tabsOnly}
    description={page === "Vendors" ? "Manage business workspaces, onboarding, and subscriptions." : page === "Plans" ? "Set pricing, staff limits, and location limits for vendors." : undefined}
    activePath={parentPages.find(item => item.label === page)?.path} actions={actions} />
}

export function PlatformPageSkeleton({ page }: { page: "Overview" | "Vendors" | "Plans" }) {
  return (
    <section aria-label={`Loading ${page}`} className="flex flex-col gap-4">
      <PlatformTabs page={page} actions={<Skeleton aria-hidden="true" className="h-9 w-24 sm:h-7" />} />
      <span role="status" className="sr-only">Loading {page.toLowerCase()}…</span>
      {page === "Overview" ? (
        <div aria-hidden="true" className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 rounded-card border bg-card p-4">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-2/3 max-w-64" />
            <Skeleton className="h-7 w-24" />
          </div>
          <SkeletonCards columns="grid-cols-2 lg:grid-cols-4" />
          <SkeletonCards columns="lg:grid-cols-2" count={2} />
        </div>
      ) : (
        <div aria-hidden="true" className="flex flex-col gap-3">
          {page === "Vendors" && <SkeletonCards columns="grid-cols-2 lg:grid-cols-3" count={3} />}
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-full max-w-sm sm:h-7" />
            <Skeleton className="h-9 w-24 sm:h-7" />
          </div>
          {page === "Vendors" && <div className="flex flex-wrap gap-2">
            {[0, 1, 2].map(filter => <Skeleton key={filter} className="h-9 w-24 sm:h-7" />)}
          </div>}
          {page === "Plans" ? <SkeletonCards columns="sm:grid-cols-2 xl:grid-cols-3" count={3} /> : <SkeletonRows count={5} />}
        </div>
      )}
    </section>
  )
}

export function WorkspaceCardsSkeleton({ label }: { label: string }) {
  return <LoadingLayout label={label}><SkeletonCards /></LoadingLayout>
}

export function PlatformPageError({ error, reset, workspace = "platform" }: ErrorComponentProps & { workspace?: "platform" | "vendor" }) {
  const router = useRouter()
  const pathname = useRouterState({ select: state => state.location.pathname })
  if (error instanceof ApiError && error.status === 401) {
    return <Navigate to={workspace === "vendor" ? signInPath() : "/platform"} replace />
  }

  const page = workspace === "platform" ? workspacePage(parentPages, pathname) : undefined
  return <div className="flex flex-col gap-4">
    {page && <PlatformTabs page={page.label} />}
    <Alert variant="destructive" className="gap-3">
      <AlertDescription>{error instanceof ApiError ? error.message : "The page could not load. Please try again."}</AlertDescription>
      <Button className="justify-self-start" variant="outline" onClick={() => {
        void router.invalidate({ sync: true }).then(reset)
      }}>
        Retry
      </Button>
    </Alert>
  </div>
}
