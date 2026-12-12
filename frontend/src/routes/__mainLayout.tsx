import { useEffect, useState } from "react"
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router"
import { menuItems } from "@/config/menu"
import { ensureSession, getUserById, logout } from "@/lib/api"
import { describeInstant, readSession, signInPath } from "@/lib/session"
import type { User } from "@/lib/types"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ThemeToggle } from "@/components/theme-toggle"
import { WorkspaceBreadcrumb } from "@/components/workspace-breadcrumb"

export const Route = createFileRoute("/__mainLayout")({
  component: RouteComponent,
  // The app is only reachable with a live session. `ensureSession` rather than a
  // plain read, so an access token that aged out while the tab was closed is
  // refreshed here instead of bouncing the user out of a week-old login.
  //
  // Only a *dead refresh token* redirects. The access token is short-lived by
  // design (1h against a 7d refresh), so treating an expired access token as
  // signed-out would throw people out every hour.
  beforeLoad: async () => {
    const path = signInPath()
    if (!(await ensureSession())) throw redirect({ to: path })
  },
})

function RouteComponent() {
  return (
    <SidebarProvider
      style={{ "--sidebar-width": "12rem" } as React.CSSProperties}
    >
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <LayoutHeader />
        <div className="workspace-content">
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
  const { state, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  // Read once: `beforeLoad` has already guaranteed a live session by the time
  // this renders, and a refresh can move the clock under us mid-render.
  // ponytail: no subscription or interval — the label refreshes on navigation.
  // Add one if the countdown ever needs to tick live.
  const [session] = useState(() => readSession())
  const [user, setUser] = useState<User | null>(null)

  // Fetch the signed-in user by the id in the session (taken from the token's
  // `sub`) so the footer shows a real name and role instead of placeholders.
  //
  // `role_name` is display only — the server authorises on `role_code`. Failures
  // are swallowed on purpose: a sidebar is not worth an error boundary, and the
  // footer falls back to the token's own claims.
  useEffect(() => {
    const userUuid = session?.user_uuid
    if (!userUuid) return

    let cancelled = false
    getUserById(userUuid)
      .then((record) => {
        if (!cancelled) setUser(record)
      })
      .catch(() => {
        if (!cancelled) setUser(null)
      })

    return () => {
      cancelled = true
    }
    // Re-fetch when the id changes, not on every render — `session` is captured
    // once above, so this runs once per mount.
  }, [session?.user_uuid])

  // Prefer the fetched record; fall back to the token's own claims so the footer
  // shows the right person immediately rather than "User" for a few hundred ms.
  const claims = session?.user_data
  const name =
    user?.name ||
    claims?.name ||
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    [claims?.first_name, claims?.last_name].filter(Boolean).join(" ") ||
    user?.user_name ||
    claims?.user_name ||
    "User"
  const email = user?.email ?? claims?.email ?? ""
  // `role_name` is the label joined from `role_id`; older users have no role_id,
  // so fall back to the raw code rather than showing nothing.
  const role = user?.role_name ?? claims?.role_name ?? user?.role_code ?? claims?.role_code ?? ""
  const initial = name.trim().charAt(0).toUpperCase() || "U"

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
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
            <Link
              to="/home"
              className="flex h-8 items-center gap-2 rounded-md p-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground group-data-[collapsible=icon]:w-auto group-data-[collapsible=icon]:p-0"
            >
              <Avatar size="sm">
                <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground">
                  B
                </AvatarFallback>
              </Avatar>
              {state === "expanded" && (
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="font-semibold">Bizly</span>
                  <span className="text-xs">v0.0.1</span>
                </div>
              )}
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarSeparator className="mx-0" />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {menuItems.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    render={<Link to={item.to} />}
                    onClick={() => setOpenMobile(false)}
                    tooltip={item.title}
                    isActive={pathname === item.to || pathname.startsWith(item.to + "/")}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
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
                nativeButton={false}
                render={
                  <div className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md p-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground group-data-[collapsible=icon]:w-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0" />
                }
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
                  <div className="h-px bg-border" />
                  <Button
                    variant="ghost"
                    className="h-auto w-full justify-start p-2 text-sm font-normal"
                  >
                    Profile
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-auto w-full justify-start p-2 text-sm font-normal"
                  >
                    Settings
                  </Button>
                  <div className="h-px bg-border" />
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
    <header className="app-header flex h-12 shrink-0 items-center gap-2 border-b">
      <SidebarTrigger />
      <WorkspaceBreadcrumb />
      <div className="flex-1" />
      <ThemeToggle />
    </header>
  )
}
