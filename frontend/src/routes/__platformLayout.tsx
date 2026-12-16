import { Link, Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { Gauge, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WorkspaceBreadcrumb } from "@/components/workspace-breadcrumb"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar"
import { readPlatformAccount, signOutPlatform } from "@/lib/api"
import { readPlatformSession } from "@/lib/session"
import { canOpenPage, parentPages, workspacePage } from "@/config/menu"

export const Route = createFileRoute("/__platformLayout")({
  beforeLoad: ({ location }) => {
    const session = readPlatformSession()
    const page = workspacePage(parentPages, location.pathname)
    if (!session || !page || !canOpenPage(session.user_data, page)) throw redirect({ to: "/platform" })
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
    <SidebarProvider className="workspace-shell min-h-0">
      <Sidebar>
        <SidebarHeader className="workspace-bar justify-center border-sidebar-border px-4 font-semibold">Bizly Platform</SidebarHeader>
        <SidebarContent>
          <PlatformNavigation roleCode={account.role_code} />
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
      <SidebarInset className="min-h-0 min-w-0">
        <header className="workspace-bar workspace-header flex items-center gap-3 px-4 sm:px-6">
          <SidebarTrigger />
          <WorkspaceBreadcrumb />
        </header>
        <div className="workspace-content" data-scroll-restoration-id="workspace-content" tabIndex={0} role="region" aria-label="Workspace content">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

function PlatformNavigation({ roleCode }: { roleCode: string }) {
  const { setOpenMobile } = useSidebar()
  const landing = parentPages.find(page => !page.hidden && canOpenPage({ role_code: roleCode }, page))
  if (!landing) return null
  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to={landing.path} />} onClick={() => setOpenMobile(false)} isActive>
              <Gauge aria-hidden />
              <span>Platform</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
