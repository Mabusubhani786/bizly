import { Link } from "@tanstack/react-router"
import { Bell } from "lucide-react"
import { canOpenPage, vendorPages, type WorkspaceAccount } from "@/config/menu"
import { ThemeToggle } from "@/components/theme-toggle"
import { WorkspaceBreadcrumb } from "@/components/workspace-breadcrumb"
import { buttonVariants } from "@/components/ui/buttonVariants"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function WorkspaceHeader({ account }: { account: WorkspaceAccount }) {
  const vendor = account.role_code === "VENDOR_OWNER" || account.role_code === "VENDOR_STAFF"
  const notifications = vendorPages.find(page => page.id === "notifications" && canOpenPage(account, page))

  return <header className="workspace-bar workspace-header flex items-center gap-2 px-3 sm:gap-3 sm:px-6">
    <SidebarTrigger />
    <Separator orientation="vertical" className="my-4" />
    <WorkspaceBreadcrumb account={account} />
    {vendor && <div className="ml-auto flex shrink-0 items-center gap-1.5">
      {notifications && <Link className={buttonVariants({ variant: "outline", size: "icon-sm" })}
        to={notifications.path} activeOptions={{ exact: true, includeSearch: false }}
        aria-label="Open notifications" title="Notifications">
        <Bell aria-hidden />
      </Link>}
      <ThemeToggle />
    </div>}
  </header>
}
