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

export function PlatformTabs({ page, actions }: { page: string; actions?: ReactNode }) {
  return <WorkspaceTabs label={page} navigationLabel="Platform" pages={parentPages}
    activePath={parentPages.find(item => item.label === page)?.path} actions={actions} />
}

export function PlatformPageSkeleton({ page }: { page: string }) {
  return (
    <section aria-label={`Loading ${page}`} aria-busy="true" className="space-y-6">
      {page === "Workspace" ? <Skeleton aria-hidden="true" className="h-11 w-full motion-reduce:animate-none" />
        : <PlatformTabs page={page} actions={<Skeleton aria-hidden="true" className="h-8 w-24 motion-reduce:animate-none" />} />}
      <span role="status" className="sr-only">Loading {page.toLowerCase()}…</span>
      {page === "Vendors" ? (
        <div aria-hidden="true" className="space-y-4">
          <Card><CardContent className="grid gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-9 motion-reduce:animate-none" />
            ))}
          </CardContent></Card>
          <Card><CardContent className="flex flex-col gap-3">
            <Skeleton className="h-5 w-1/2 motion-reduce:animate-none" />
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-9 motion-reduce:animate-none" />
            ))}
          </CardContent></Card>
        </div>
      ) : (
        <div aria-hidden="true" className={page === "Overview" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
          {Array.from({ length: page === "Overview" ? 6 : 3 }, (_, index) => (
            <Card key={index}><CardContent className="flex flex-col gap-3">
              <Skeleton className="h-4 w-3/4 motion-reduce:animate-none" />
              <Skeleton className="h-6 w-1/3 motion-reduce:animate-none" />
              {page === "Plans" && <Skeleton className="h-8 w-20 motion-reduce:animate-none" />}
            </CardContent></Card>
          ))}
        </div>
      )}
    </section>
  )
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
