import { Link, Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { BizlyIcon } from "@/components/bizly-icon"
import { LogoutConfirmation } from "@/components/logout-confirmation"
import { WorkspaceIdentity, WorkspaceShell } from "@/components/workspace-shell"
import { AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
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
  const session = readPlatformSession()
  const navigate = useNavigate()
  const signOut = async () => {
    try { await signOutPlatform() } catch { /* The browser session was cleared. */ }
    await navigate({ to: "/platform", replace: true })
  }
  return (
    <WorkspaceShell account={account} sidebar={
      <Sidebar collapsible="icon">
        <SidebarHeader className="workspace-sidebar-header">
          <Link to="/platform/overview" className="rounded-control" aria-label="Bizly Platform overview">
            <WorkspaceIdentity platform name="Bizly Platform" detail="Platform administration" />
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <PlatformNavigation roleCode={account.role_code} />
        </SidebarContent>
        <SidebarFooter className="gap-3 p-4">
          <Link to="/color-palette" search={{ from: "platform" }} className="platform-account-details w-fit text-sm text-sidebar-muted underline-offset-4 hover:underline">
            Color palette
          </Link>
          <div className="platform-account-details min-w-0 text-sm">
            <p className="truncate font-medium">{account.user_name}</p>
            <p className="truncate text-sidebar-muted">{account.email}</p>
          </div>
          <LogoutConfirmation onLogout={signOut} name={account.user_name} email={account.email} expiresAt={session?.access_expires_at}>
            <AlertDialogTrigger render={<Button variant="ghost" className="border-sidebar-border text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring" />}>
              <BizlyIcon name="logout" aria-hidden data-icon="inline-start" />Log out
            </AlertDialogTrigger>
          </LogoutConfirmation>
        </SidebarFooter>
      </Sidebar>
    }><Outlet /></WorkspaceShell>
  )
}

function PlatformNavigation({ roleCode }: { roleCode: string }) {
  const { setOpenMobile } = useSidebar()
  const landing = parentPages.find(page => !page.hidden && canOpenPage({ role_code: roleCode }, page))
  if (!landing) return null
  return (
    <SidebarGroup>
      <span className="workspace-nav-title">Platform</span>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to={landing.path} aria-label="Platform" />} onClick={() => setOpenMobile(false)} isActive>
              <BizlyIcon name="grid" />
              <span>Platform</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
