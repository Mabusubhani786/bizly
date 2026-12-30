import type { ReactNode } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export function LoadingLayout({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div role="status" aria-label={label} className={className}>
    <div aria-hidden="true" className="flex flex-col gap-3">{children}</div>
  </div>
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return <div className="divide-y rounded-card border bg-card">
    {Array.from({ length: count }, (_, index) => <div key={index} className="flex min-h-10 items-center gap-2.5 px-3 py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Skeleton className="h-3 w-2/5 max-w-40" />
        <Skeleton className="h-2.5 w-1/3 max-w-28" />
      </div>
      <Skeleton className="hidden h-3 w-16 sm:block" />
      <Skeleton className="h-3 w-10" />
    </div>)}
  </div>
}

export function SkeletonFields({ count = 3, className }: { count?: number; className?: string }) {
  return <div className={cn("grid gap-2.5", className)}>
    {Array.from({ length: count }, (_, index) => <div key={index} className="flex min-w-0 flex-col gap-1.5">
      <Skeleton className="h-2.5 w-20 max-w-full" />
      <div className="flex h-9 items-center rounded-control border bg-card px-2.5 sm:h-7">
        <Skeleton className="h-2.5 w-2/3 max-w-32" />
      </div>
    </div>)}
  </div>
}

export function SkeletonCards({ columns = "sm:grid-cols-2", count = 4, image = false }: {
  columns?: string; count?: number; image?: boolean
}) {
  return <div className={cn("grid gap-3", columns)}>
    {Array.from({ length: count }, (_, index) => <Card key={index} className="min-w-0 gap-0 border py-0 ring-0">
      {image && <div className="grid aspect-[3/2] place-items-center border-b bg-muted/35"><Skeleton className="size-8" /></div>}
      <CardContent className="flex flex-col gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3 w-2/5 max-w-32" />
          <Skeleton className="h-3 w-10 shrink-0" />
        </div>
        <Skeleton className="h-3 w-3/5 max-w-40" />
        <Skeleton className="h-2.5 w-2/5 max-w-28" />
      </CardContent>
    </Card>)}
  </div>
}

export function PageLoading() {
  return <LoadingLayout label="Loading page" className="mx-auto w-full max-w-5xl p-4 sm:p-6">
    <div className="flex flex-col gap-2 border-b pb-3">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-3 w-2/3 max-w-56" />
    </div>
    <SkeletonCards columns="grid-cols-2 lg:grid-cols-4" />
    <SkeletonRows />
  </LoadingLayout>
}
