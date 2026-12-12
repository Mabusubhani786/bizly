import { Fragment } from "react"
import { Link, useMatches } from "@tanstack/react-router"
import { vendorPages, workspacePage } from "@/config/menu"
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

export function WorkspaceBreadcrumb() {
  const routes = useMatches({
    select: matches => matches.flatMap(({ routeId, pathname, staticData }) => {
      const label = staticData.breadcrumb ?? (routeId.endsWith("/workspace/$section")
        ? workspacePage(vendorPages, pathname)?.label : undefined)
      return label ? [{ routeId, pathname, label }] : []
    }),
  })
  const current = routes.at(-1)
  if (!current) return null

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap text-sidebar-muted">
        {routes.slice(0, -1).map(route => (
          <Fragment key={route.routeId}>
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbLink
                className="truncate rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring"
                render={<Link to={route.pathname} activeOptions={{ exact: true }} />}
              >
                {route.label}
              </BreadcrumbLink>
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
