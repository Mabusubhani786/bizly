import { Link, Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { Building2, Gauge, Layers, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceBreadcrumb } from "@/components/workspace-breadcrumb"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar"
import { readPlatformAccount, signOutPlatform } from "@/lib/api"
import { readPlatformSession } from "@/lib/session"

const platformMenu = [
  { label: "Overview", to: "/platform/overview", icon: Gauge },
  { label: "Vendors", to: "/platform/vendors", icon: Building2 },
  { label: "Plans", to: "/platform/plans", icon: Layers },
] as const

export const Route = createFileRoute("/__platformLayout")({
  beforeLoad: () => {
    if (!readPlatformSession()) throw redirect({ to: "/platform" })
  },
  loader: async ({ abortController }) => {
    const account = await readPlatformAccount(abortController.signal)
    if (!account) throw redirect({ to: "/platform" })
    return account
  },
  component: PlatformLayout,
})

function PlatformLayout() {
  const account = Route.useLoaderData()
  const navigate = useNavigate()
  const signOut = async () => {
    try { await signOutPlatform() } catch { /* The browser session was cleared. */ }
    await navigate({ to: "/platform", replace: true })
  }
  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="px-4 py-4 font-semibold">Bizly Platform</SidebarHeader>
        <SidebarContent>
          <PlatformNavigation />
        </SidebarContent>
        <SidebarFooter className="gap-3 p-4">
          <Link to="/color-palette" search={{ from: "platform" }} className="w-fit text-sm text-sidebar-muted underline-offset-4 hover:underline">
            Color palette
          </Link>
          <div className="min-w-0 text-sm">
            <p className="truncate font-medium">{account.user_name}</p>
            <p className="truncate text-sidebar-muted">{account.email}</p>
          </div>
          <Button variant="ghost" className="border-sidebar-border text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring" onClick={() => void signOut()}><LogOut aria-hidden />Sign out</Button>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <header className="app-header flex h-14 items-center gap-2 border-b">
          <SidebarTrigger />
          <WorkspaceBreadcrumb />
        </header>
        <div className="workspace-content"><Outlet /></div>
      </SidebarInset>
    </SidebarProvider>
  )
}

function PlatformNavigation() {
  const { setOpenMobile } = useSidebar()

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {platformMenu.map(item => (
            <SidebarMenuItem key={item.to}>
              <SidebarMenuButton
                render={<Link to={item.to} activeProps={{ "aria-current": "page", className: "bg-sidebar-accent font-medium text-sidebar-accent-foreground" }} />}
                onClick={() => setOpenMobile(false)}
              >
                <item.icon aria-hidden />
                <span>{item.label}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
