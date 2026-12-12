import { Navigate, useRouter, type ErrorComponentProps } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api"

type PlatformPage = "Overview" | "Vendors" | "Plans"

export function PlatformPageSkeleton({ page }: { page: PlatformPage }) {
  return (
    <section aria-label={`Loading ${page}`} aria-busy="true" className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{page}</h1>
        <Skeleton aria-hidden="true" className="h-8 w-24 motion-reduce:animate-none" />
      </div>
      <span role="status" className="sr-only">Loading {page.toLowerCase()}…</span>
      {page === "Vendors" ? (
        <div aria-hidden="true" className="space-y-4">
          <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-9 motion-reduce:animate-none" />
            ))}
          </div>
          <div className="space-y-3 rounded-lg border p-4">
            <Skeleton className="h-5 w-1/2 motion-reduce:animate-none" />
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-9 motion-reduce:animate-none" />
            ))}
          </div>
        </div>
      ) : (
        <div aria-hidden="true" className={page === "Overview" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
          {Array.from({ length: page === "Overview" ? 6 : 3 }, (_, index) => (
            <div key={index} className="space-y-3 rounded-lg border p-4">
              <Skeleton className="h-4 w-3/4 motion-reduce:animate-none" />
              <Skeleton className="h-6 w-1/3 motion-reduce:animate-none" />
              {page === "Plans" && <Skeleton className="h-8 w-20 motion-reduce:animate-none" />}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function PlatformPageError({ error, reset }: ErrorComponentProps) {
  const router = useRouter()
  if (error instanceof ApiError && error.status === 401) {
    return <Navigate to="/platform" replace />
  }

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <p role="alert" className="text-sm text-destructive">
        {error instanceof ApiError ? error.message : "The page could not load. Please try again."}
      </p>
      <Button variant="outline" onClick={() => {
        void router.invalidate({ sync: true }).then(reset)
      }}>
        Retry
      </Button>
    </div>
  )
}
