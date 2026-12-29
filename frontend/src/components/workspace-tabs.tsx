import { useLayoutEffect, useRef, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { cn } from "cn"

type WorkspaceTab = { path: string; label: string }

export function WorkspaceTabs({ label, activePath, navigationLabel = label, pages, actions, toolbar, description, tabsOnly }: {
  label: string
  description?: string
  tabsOnly?: boolean
  activePath?: string
  navigationLabel?: string
  pages?: readonly WorkspaceTab[]
  actions?: ReactNode
  toolbar?: ReactNode
}) {
  const rail = useRef<HTMLElement>(null)
  const hasToolbar = Boolean(toolbar)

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
      {!tabsOnly && <div className="workspace-page-heading order-1 flex flex-wrap items-end justify-between">
        <div className="min-w-0"><h1 className="hospitality-heading wrap-anywhere">{label}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>}
      {pages && <div className={cn("order-0 min-w-0",
        hasToolbar && "grid gap-2 @min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(15rem,21rem)] @min-[44rem]:items-center")}>
        <nav ref={rail} aria-label={`${navigationLabel} tabs`}
          className="workspace-tab-rail relative flex min-w-0 items-stretch overflow-x-auto overscroll-x-contain border bg-card [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:bg-muted-foreground/50">
          {pages.map(page => <Link key={page.path} to={page.path} preload={page.path === activePath ? false : "intent"}
            activeOptions={{ exact: true, includeSearch: false, includeHash: false }}
            className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground sm:px-3">
            {page.label}
          </Link>)}
        </nav>
        {toolbar && <div className="min-w-0">{toolbar}</div>}
      </div>}
    </div>
  )
}
