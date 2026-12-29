import { Link } from "@tanstack/react-router"
import { BizlyIcon } from "@/components/bizly-icon"
import { canOpenPage, vendorPages, type WorkspaceAccount } from "@/config/menu"
import { ThemeToggle } from "@/components/theme-toggle"
import { WorkspacePageFinder } from "@/components/workspace-page-finder"
import { WorkspaceBreadcrumb } from "@/components/workspace-breadcrumb"
import { buttonVariants } from "@/components/ui/buttonVariants"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function WorkspaceHeader({ account }: { account: WorkspaceAccount & { locations?: { name: string }[] } }) {
  const vendor = account.role_code === "VENDOR_OWNER" || account.role_code === "VENDOR_STAFF"
  const notifications = vendorPages.find(page => page.id === "notifications" && canOpenPage(account, page))

  return <header className="workspace-bar workspace-header">
    <SidebarTrigger />
    <WorkspaceBreadcrumb account={account} />
    <div className="workspace-header-actions">
      <WorkspacePageFinder account={account} />
      <span className="workspace-location" title={vendor ? account.locations?.map(location => location.name).join(", ") : undefined}>
        {vendor && <BizlyIcon name="pin" />}{vendor ? account.locations?.length === 1 ? account.locations[0].name : "Workspace locations" : "Platform operations"}
      </span>
      {notifications && <Link className={buttonVariants({ variant: "outline", size: "icon-sm" })}
        to={notifications.path} activeOptions={{ exact: true, includeSearch: false }}
        aria-label="Open notifications" title="Notifications">
        <BizlyIcon name="bell" />
      </Link>}
      <ThemeToggle />
    </div>
  </header>
}
