import { useEffect, useState } from "react"
import { ChevronRight, KeyRound, LogOut, Settings } from "lucide-react"
import { BizlyIcon } from "@/components/bizly-icon"
import { LogoutConfirmation } from "@/components/logout-confirmation"
import { WorkspaceIdentity, WorkspaceShell } from "@/components/workspace-shell"
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router"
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
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/buttonVariants"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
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
    const page = workspacePage(vendorPages, location.pathname)
    const fresh = session.user_data.role_code === "VENDOR_STAFF" && !!page && !page.roles.includes("VENDOR_STAFF")
    const [account, profile] = await Promise.all([
      getUserById(session.user_uuid, { fresh }).catch(() => session.user_data),
      page?.id === "dashboard" ? readVendorProfile().catch(() => null) : null,
    ])
    if (account.role_code === "VENDOR_OWNER" && profile?.setup_required && !profile.setup_completed) {
      throw redirect({ to: "/settings", replace: true })
    }
    const isLandingRedirect = location.pathname === "/" || location.pathname.replace(/\/+$/, "") === "/home"
    if (!isLandingRedirect && (!page || !canOpenPage(account, page))) {
      throw redirect({ to: "/dashboard", replace: true })
    }
    return { account, profile }
  },
})

function RouteComponent() {
  const { account } = Route.useRouteContext()
  return <WorkspaceShell account={account} sidebar={<AppSidebar />}><Outlet /></WorkspaceShell>
}

const accountLinkClass = buttonVariants({ variant: "ghost", size: "sm", className: "w-full justify-start gap-2 px-1.5" })
const accountIconClass = "size-5 rounded-control border bg-muted/60 p-0.5 text-muted-foreground"

function AppSidebar() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const { setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  // Read once: `beforeLoad` has already guaranteed a live session by the time
  // this renders, and a refresh can move the clock under us mid-render.
  // ponytail: no subscription or interval — the label refreshes on navigation.
  // Add one if the countdown ever needs to tick live.
  const session = readSession()
  const { account } = Route.useRouteContext()
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof readVendorProfile>>>()
  useEffect(() => {
    let current = true
    void readVendorProfile().then(result => { if (current) setProfile(result) }).catch(() => {})
    return () => { current = false }
  }, [account.uuid])
  const menuItems = vendorNavigation(account)
  const name = account.name || [account.first_name, account.last_name].filter(Boolean).join(" ") || account.user_name
  const email = account.email ?? ""
  const role = account.role_name ?? account.role_code
  const initial = name.trim().charAt(0).toUpperCase() || "U"
  const active = (item: WorkspacePage) => workspacePage([item], pathname) === item

  const onLogout = async () => {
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
      <SidebarHeader className="workspace-sidebar-header">
        <WorkspaceIdentity name={profile?.name || session?.decode_token.vendor_name || "Workspace"} logo={profile?.logo_url}
          detail={[session?.customer_code, role].filter(Boolean).join(" · ")} />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Workspace navigation">
        <SidebarGroup>
          <span className="workspace-nav-title">Workspace</span>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {menuItems.map(item => {
                const pages = "children" in item ? item.children : [item]
                const selected = pages.some(active)
                return <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton render={<Link to={pages[0].path} preload="intent" aria-label={item.label} aria-current={selected ? "true" : undefined} />}
                    onClick={() => setOpenMobile(false)} tooltip={item.label} isActive={selected}>
                    <BizlyIcon name={workspaceIcon(item)} /><span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarRail />
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
            <LogoutConfirmation onLogout={onLogout} name={name} email={email}
              expiresAt={session?.access_expires_at} timeZone={session?.time_zone}>
              <Popover open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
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
                    <div className="workspace-account-label flex flex-col gap-0.5 leading-none">
                      <span className="truncate font-semibold">{name}</span>
                      {role && (
                        <span className="truncate text-xs text-sidebar-muted">{role}</span>
                      )}
                    </div>
                </PopoverTrigger>
                <PopoverContent side="right" align="start" sideOffset={8}
                  className="w-72 max-w-(--available-width) gap-0 overflow-hidden border p-0 shadow-lg ring-0">
                  <header className="grid gap-2.5 border-b bg-linear-to-b from-muted/60 to-popover px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <PopoverTitle className="text-2xs font-bold tracking-wide text-muted-foreground uppercase">Account overview</PopoverTitle>
                      <Badge variant="outline" className="border-[var(--atelier-metal)] bg-muted/45 font-semibold">{role}</Badge>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Avatar className="ring-1 ring-[var(--atelier-metal)] ring-offset-1 ring-offset-popover" aria-hidden>
                        <AvatarFallback className="bg-primary font-bold text-primary-foreground">{initial}</AvatarFallback>
                      </Avatar>
                      <div className="grid min-w-0 gap-0.5">
                        <p className="truncate font-bold" title={name}>{name}</p>
                        {email && <p className="truncate text-xs text-muted-foreground" title={email}>{email}</p>}
                      </div>
                    </div>
                  </header>
                  <nav aria-label="Account preferences" className="grid gap-1 px-2 py-2">
                    <p className="px-1.5 pb-0.5 text-2xs font-bold tracking-wide text-muted-foreground uppercase">Preferences</p>
                    {account.role_code === "VENDOR_OWNER" && <Link to="/settings" className={accountLinkClass}
                      onClick={() => setAccountMenuOpen(false)}>
                      <Settings aria-hidden className={accountIconClass} />
                      Settings
                      <ChevronRight aria-hidden className="ml-auto size-3 text-muted-foreground" />
                    </Link>}
                    <Link to="/account-password" search={{ customer: session?.customer_code ?? "", mode: "change" }}
                      className={accountLinkClass} onClick={() => setAccountMenuOpen(false)}>
                      <KeyRound aria-hidden className={accountIconClass} />
                      Change password
                      <ChevronRight aria-hidden className="ml-auto size-3 text-muted-foreground" />
                    </Link>
                  </nav>
                  <footer className="grid gap-1.5 border-t bg-muted/35 p-2">
                    {session && (
                      <div className="flex items-center gap-2 rounded-control border bg-popover px-2 py-1.5">
                        <span className="size-1.5 shrink-0 rounded-full bg-primary ring-2 ring-primary/15" aria-hidden />
                        <div className="grid min-w-0 gap-0.5">
                          <p className="text-2xs font-bold tracking-wide text-muted-foreground uppercase">Active session</p>
                          <p className="text-xs font-semibold tabular-nums">
                            Expires <time dateTime={new Date(session.access_expires_at).toISOString()}>
                              {describeInstant(session.access_expires_at, session).local}
                            </time>
                          </p>
                        </div>
                      </div>
                    )}
                    <AlertDialogTrigger render={<Button variant="ghost"
                      className="w-full justify-start gap-2 px-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive" />}>
                      <LogOut aria-hidden className="size-5 rounded-control border border-destructive/20 bg-destructive/10 p-0.5" />
                      Log out
                    </AlertDialogTrigger>
                  </footer>
                </PopoverContent>
              </Popover>
            </LogoutConfirmation>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
