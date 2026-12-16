import { Fragment } from "react"
import { Link, useMatches } from "@tanstack/react-router"
import { canOpenPage, parentPages, vendorPages, vendorTabs, workspacePage, type WorkspaceAccount } from "@/config/menu"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    breadcrumb?: string
  }
}

export function WorkspaceBreadcrumb({ account }: { account: WorkspaceAccount }) {
  const routes = useMatches({
    select: matches => matches.flatMap(({ routeId, pathname, staticData }) => {
      const label = staticData.breadcrumb ?? (routeId.endsWith("/workspace/$section")
        ? workspacePage(vendorPages, pathname)?.label : undefined)
      return label ? [{ routeId, pathname, label }] : []
    }),
  })
  const current = routes.at(-1)
  if (!current) return null

  const page = workspacePage(vendorPages, current.pathname)
  const section = page && vendorTabs(account, page)
  const platformHome = workspacePage(parentPages, current.pathname) &&
    parentPages.find(item => !item.hidden && canOpenPage(account, item))
  const parents: { routeId: string; label: string; pathname: string }[] = routes.slice(0, -1)
  if (section?.pages) {
    parents.unshift({ routeId: "vendor-section", label: section.navigationLabel, pathname: section.pages[0].path })
  } else if (platformHome) {
    parents.unshift({ routeId: "platform-section", label: "Platform", pathname: platformHome.path })
  }

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap text-muted-foreground">
        {parents.map(route => (
          <Fragment key={route.routeId}>
            <BreadcrumbItem className="min-w-0">
              {route.pathname === current.pathname ? <span className="truncate">{route.label}</span> : <BreadcrumbLink
                className="truncate rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                render={<Link to={route.pathname} activeOptions={{ exact: true }} />}
              >
                {route.label}
              </BreadcrumbLink>}
            </BreadcrumbItem>
            <BreadcrumbSeparator className="shrink-0" />
          </Fragment>
        ))}
        <BreadcrumbItem className="min-w-0">
          <BreadcrumbPage className="truncate font-medium">{current.label}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}
