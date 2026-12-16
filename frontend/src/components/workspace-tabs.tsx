import { useLayoutEffect, useRef, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { cn } from "cn"

type WorkspaceTab = { path: string; label: string }

export function WorkspaceTabs({ label, activePath, navigationLabel = label, pages, actions, toolbar, filter }: {
  label: string
  activePath?: string
  navigationLabel?: string
  pages?: readonly WorkspaceTab[]
  actions?: ReactNode
  toolbar?: ReactNode
  filter?: ReactNode
}) {
  const rail = useRef<HTMLElement>(null)
  const hasToolbar = Boolean(toolbar || filter)

  useLayoutEffect(() => {
    const nav = rail.current
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !active) return
    const reveal = () => {
      const left = active.offsetLeft - 4
      const right = active.offsetLeft + active.offsetWidth + 4
      if (left < nav.scrollLeft) nav.scrollLeft = left
      else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth
    }
    // Router scroll restoration runs after the route commits.
    const frame = requestAnimationFrame(reveal)
    const resize = new ResizeObserver(reveal)
    resize.observe(nav)
    resize.observe(active)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
    }
  }, [activePath])

  return (
    <div className="@container flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{label}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {pages && <div className={cn("min-w-0",
        hasToolbar && "grid gap-2 @min-[44rem]:items-end @min-[44rem]:border-b",
        hasToolbar && (filter ? "@min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(15rem,27rem)]"
          : "@min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(15rem,21rem)]"))}>
        <nav ref={rail} aria-label={`${navigationLabel} tabs`}
          className={cn("relative flex min-w-0 items-stretch overflow-x-auto overscroll-x-contain border-b [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:bg-muted-foreground/50", hasToolbar && "@min-[44rem]:border-b-0")}>
          {pages.map(page => <Link key={page.path} to={page.path} preload={page.path === activePath ? false : "intent"}
            activeOptions={{ exact: true, includeSearch: false, includeHash: false }}
            className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-2 pt-0.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring aria-[current=page]:border-primary aria-[current=page]:text-foreground sm:px-3">
            {page.label}
          </Link>)}
        </nav>
        {hasToolbar && <div className="flex min-w-0 items-center gap-2 @min-[44rem]:pb-1">
          {filter}
          {toolbar && <div className="min-w-0 flex-1">{toolbar}</div>}
        </div>}
      </div>}
    </div>
  )
}
