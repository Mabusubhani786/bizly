import { useLayoutEffect, useRef, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"

type WorkspaceTab = { path: string; label: string }

export function WorkspaceTabs({ label, activePath, navigationLabel = label, pages, actions }: {
  label: string
  activePath?: string
  navigationLabel?: string
  pages?: readonly WorkspaceTab[]
  actions?: ReactNode
}) {
  const rail = useRef<HTMLElement>(null)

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

  if (!pages && !actions) return <h1 className="sr-only">{label}</h1>

  return (
    <div className="flex min-w-0 items-center gap-2 border-b sm:gap-4">
      <h1 className="sr-only">{label}</h1>
      {pages && <nav ref={rail} aria-label={`${navigationLabel} tabs`}
        className="relative flex min-w-0 flex-1 items-stretch overflow-x-auto overscroll-x-contain px-1 [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:bg-muted-foreground/50">
        {pages.map(page => <Link key={page.path} to={page.path}
          activeOptions={{ exact: true, includeSearch: false, includeHash: false }}
          aria-current={page.path === activePath ? "page" : undefined}
          className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-2 pt-0.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring aria-[current=page]:border-primary aria-[current=page]:text-foreground sm:px-3">
          {page.label}
        </Link>)}
      </nav>}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-2 pb-1 sm:pb-0">{actions}</div>}
    </div>
  )
}
