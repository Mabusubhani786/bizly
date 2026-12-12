import { Link, Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { Building2, Gauge, Layers, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger,
} from "@/components/ui/sidebar"
import { readPlatformAccount, signOutPlatform } from "@/lib/api"

const platformMenu = [
  { label: "Overview", to: "/platform/overview", icon: Gauge },
  { label: "Vendors", to: "/platform/vendors", icon: Building2 },
  { label: "Plans", to: "/platform/plans", icon: Layers },
] as const

export const Route = createFileRoute("/__platformLayout")({
  beforeLoad: async () => {
    const account = await readPlatformAccount()
    if (!account) throw redirect({ to: "/platform" })
    return { account }
  },
  component: PlatformLayout,
})

function PlatformLayout() {
  const { account } = Route.useRouteContext()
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
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {platformMenu.map(item => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton render={<Link to={item.to} activeProps={{ "aria-current": "page", className: "bg-sidebar-accent font-medium" }} />}>
                      <item.icon aria-hidden />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="gap-3 p-4">
          <div className="min-w-0 text-sm">
            <p className="truncate font-medium">{account.user_name}</p>
            <p className="truncate text-muted-foreground">{account.email}</p>
          </div>
          <Button variant="outline" onClick={() => void signOut()}><LogOut aria-hidden />Sign out</Button>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 items-center border-b px-4"><SidebarTrigger /></header>
        <main className="mx-auto w-full max-w-6xl space-y-6 p-4 md:p-8"><Outlet /></main>
      </SidebarInset>
    </SidebarProvider>
  )
}
