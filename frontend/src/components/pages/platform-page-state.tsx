import { Navigate, useRouter, useRouterState, type ErrorComponentProps } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent } from "@/components/ui/card"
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

export function PlatformPageSkeleton({ page }: { page: string }) {
  return (
    <section aria-label={`Loading ${page}`} className="space-y-4">
      <PlatformTabs page={page} actions={<Skeleton aria-hidden="true" className="h-9 w-24 sm:h-7" />} />
      <span role="status" className="sr-only">Loading {page.toLowerCase()}…</span>
      {page === "Overview" ? (
        <WorkspaceCardsSkeleton columns="grid-cols-2 lg:grid-cols-4" />
      ) : (
        <div aria-hidden="true" className="space-y-4">
          {page === "Vendors" && <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-full max-w-sm rounded-control sm:h-7" />
            {[0, 1, 2].map(filter => <Skeleton key={filter} className="h-9 w-24 rounded-control sm:h-7" />)}
          </div>}
          <div className="divide-y rounded-lg border bg-card">
            {[0, 1, 2, 3, 4].map(row => <div key={row} className="grid h-9 grid-cols-3 items-center gap-3 px-3">
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3 w-2/3" />
            </div>)}
          </div>
        </div>
      )}
    </section>
  )
}

export function WorkspaceCardsSkeleton({ label, columns = "sm:grid-cols-2" }: { label?: string; columns?: string }) {
  return <div role={label ? "status" : undefined} aria-label={label} className={`grid gap-3 ${columns}`}>
    {[0, 1, 2, 3].map(index => <Card key={index} aria-hidden="true">
      <CardContent className="space-y-3">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-6 w-2/3" />
      </CardContent>
    </Card>)}
  </div>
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
