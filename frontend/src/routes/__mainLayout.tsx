import { useState } from "react"
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router"
import { ChevronDown } from "lucide-react"
import { canOpenPage, vendorNavigation, vendorPages, workspaceIcon, workspacePage, type WorkspacePage } from "@/config/menu"
import { ensureSession, getUserById, logout, readVendorProfile } from "@/lib/api"
import { describeInstant, readSession, signInPath } from "@/lib/session"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { ThemeToggle } from "@/components/theme-toggle"
import { WorkspaceBreadcrumb } from "@/components/workspace-breadcrumb"
import { PlatformPageError } from "@/components/pages/platform-page-state"

export const Route = createFileRoute("/__mainLayout")({
  component: RouteComponent,
  errorComponent: props => <PlatformPageError {...props} workspace="vendor" />,
  // The app is only reachable with a live session. `ensureSession` rather than a
  // plain read, so an access token that aged out while the tab was closed is
  // refreshed here instead of bouncing the user out of a week-old login.
  //
  // Only a *dead refresh token* redirects. The access token is short-lived by
  // design (1h against a 7d refresh), so treating an expired access token as
  // signed-out would throw people out every hour.
  beforeLoad: async ({ location }) => {
    const path = signInPath()
    if (!(await ensureSession())) throw redirect({ to: path })
    const session = readSession()
    if (!session || !["VENDOR_OWNER", "VENDOR_STAFF"].includes(session.user_data.role_code)) {
      throw redirect({ to: path })
    }
    if (session.user_data.must_change_password) {
      throw redirect({ to: "/account-password", search: { customer: session.customer_code ?? "", mode: "change" } })
    }
    const account = await getUserById(session.user_uuid).catch(() => session.user_data)
    const page = workspacePage(vendorPages, location.pathname)
    if (account.role_code === "VENDOR_OWNER" && page?.id === "dashboard") {
      const profile = await readVendorProfile().catch(() => null)
      if (profile?.setup_required && !profile.setup_completed) throw redirect({ to: "/settings", replace: true })
    }
    const isLandingRedirect = location.pathname === "/" || location.pathname.replace(/\/+$/, "") === "/home"
    if (!isLandingRedirect && (!page || !canOpenPage(account, page))) {
      throw redirect({ to: "/dashboard", replace: true })
    }
    return { account }
  },
})

function RouteComponent() {
  return (
    <SidebarProvider
      className="workspace-shell min-h-0"
      style={{ "--sidebar-width": "14rem" } as React.CSSProperties}
    >
      <AppSidebar />
      <SidebarInset className="min-h-0 min-w-0">
        <LayoutHeader />
        <div className="workspace-content" data-scroll-restoration-id="workspace-content" tabIndex={0} role="region" aria-label="Workspace content">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

function AppSidebar() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const { state, setOpen, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  // Read once: `beforeLoad` has already guaranteed a live session by the time
  // this renders, and a refresh can move the clock under us mid-render.
  // ponytail: no subscription or interval — the label refreshes on navigation.
  // Add one if the countdown ever needs to tick live.
  const session = readSession()
  const { account } = Route.useRouteContext()
  const menuItems = vendorNavigation(account)
  const name = account.name || [account.first_name, account.last_name].filter(Boolean).join(" ") || account.user_name
  const email = account.email ?? ""
  const role = account.role_name ?? account.role_code
  const initial = name.trim().charAt(0).toUpperCase() || "U"
  const active = (item: WorkspacePage) => pathname === item.path || pathname.startsWith(item.path + "/")
  const renderPage = (item: WorkspacePage) => {
    const Icon = workspaceIcon(item)
    return <SidebarMenuItem key={item.path}>
      <SidebarMenuButton render={<Link to={item.path} aria-current={active(item) ? "page" : undefined} />}
        onClick={() => setOpenMobile(false)} tooltip={item.label} isActive={active(item)}>
        <Icon aria-hidden /><span>{item.label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  }

  const onLogout = async () => {
    setBusy(true)
    // Read the tenant BEFORE logout clears storage — this is the only moment it
    // is available, and the sign-in URL is built from it.
    const path = signInPath()
    try {
      await logout()
    } finally {
      // Navigate even if revoke threw: `logout` wipes storage either way, so
      // staying put would leave a signed-in-looking app with no session.
      await navigate({ to: path, replace: true })
    }
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="workspace-bar justify-center border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
            <Link
              to="/dashboard"
              className="flex h-8 items-center gap-2 rounded-md p-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground group-data-[collapsible=icon]:w-auto group-data-[collapsible=icon]:p-0"
            >
              <Avatar size="sm">
                <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground">
                  B
                </AvatarFallback>
              </Avatar>
              {state === "expanded" && (
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="text-xl font-semibold tracking-tight">Bizly</span>
                </div>
              )}
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Workspace navigation">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {menuItems.map(group => {
                if (!("children" in group)) return renderPage(group)
                const selected = group.children.some(active)
                const Icon = workspaceIcon(group)
                return <SidebarMenuItem key={group.id}>
                  <Collapsible key={selected ? "selected" : "idle"} defaultOpen={selected} className="group/nav">
                    <CollapsibleTrigger render={<SidebarMenuButton tooltip={group.label} isActive={selected} />}
                      onClick={() => { if (state === "collapsed") setOpen(true) }}>
                      <Icon aria-hidden /><span>{group.label}</span>
                      <ChevronDown className="ml-auto group-has-[[data-panel-open]]/nav:rotate-180 group-data-[collapsible=icon]:hidden" aria-hidden />
                    </CollapsibleTrigger>
                    <CollapsibleContent className="pl-3 group-data-[collapsible=icon]:hidden">
                      <SidebarMenu className="py-1">{group.children.map(renderPage)}</SidebarMenu>
                    </CollapsibleContent>
                  </Collapsible>
                </SidebarMenuItem>
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarRail />
      <SidebarSeparator className="mx-0" />
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
            <Popover>
              <PopoverTrigger
                openOnHover
                delay={200}
                closeDelay={200}
                render={<SidebarMenuButton className="group-data-[collapsible=icon]:justify-center" />}
              >
                <Avatar size="sm">
                  <AvatarFallback className="bg-sidebar-accent text-sidebar-accent-foreground">
                    {initial}
                  </AvatarFallback>
                </Avatar>
                {state === "expanded" && (
                  <div className="flex flex-col gap-0.5 leading-none">
                    <span className="truncate font-semibold">{name}</span>
                    {role && (
                      <span className="truncate text-xs text-sidebar-muted">{role}</span>
                    )}
                  </div>
                )}
              </PopoverTrigger>
              <PopoverContent side="right" align="start" sideOffset={8}>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 rounded-md p-2 hover:bg-muted">
                    <Avatar size="sm">
                      <AvatarFallback className="bg-sidebar-accent text-sidebar-accent-foreground">
                        {initial}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-col gap-0.5 leading-none">
                      <span className="truncate font-semibold">{name}</span>
                      {role && (
                        <span className="truncate text-xs text-muted-foreground">{role}</span>
                      )}
                      {email && (
                        <span className="truncate text-xs text-muted-foreground">{email}</span>
                      )}
                    </div>
                  </div>
                  <Separator />
                  {account.role_code === "VENDOR_OWNER" && <Button
                    render={<Link to="/settings" />}
                    nativeButton={false}
                    variant="ghost"
                    className="h-auto w-full justify-start p-2 text-sm font-normal"
                  >
                    Settings
                  </Button>}
                  <Separator />
                  <Button render={<Link to="/account-password" search={{ customer: session?.customer_code ?? "", mode: "change" }} />}
                    nativeButton={false} variant="ghost" className="h-auto w-full justify-start p-2 text-sm font-normal">
                    Change password
                  </Button>
                  {/* Expiry on the user's own clock, from the stored zone. */}
                  {session && (
                    <p className="px-2 text-xs text-muted-foreground">
                      Session expires {describeInstant(session.access_expires_at, session).local}
                    </p>
                  )}
                  <Button
                    variant="ghost"
                    className="h-auto w-full justify-start p-2 text-sm font-normal text-destructive hover:bg-destructive/10"
                    disabled={busy}
                    onClick={onLogout}
                  >
                    {busy ? "Signing out…" : "Log out"}
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function LayoutHeader() {
  return (
    <header className="workspace-bar workspace-header flex items-center gap-3 px-4 sm:px-6">
      <SidebarTrigger />
      <WorkspaceBreadcrumb />
      <div className="flex-1" />
      <ThemeToggle />
    </header>
  )
}
