import type { CSSProperties, ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { BizlyIcon, type BizlyGlyph } from "@/components/bizly-icon"
import { SidebarInset, SidebarProvider, useSidebar } from "@/components/ui/sidebar"
import { WorkspaceHeader } from "@/components/workspace-header"
import { canOpenPage, parentPages, vendorPages, workspaceIcon, type WorkspaceAccount } from "@/config/menu"

export function BizlyBrand({ home }: { home?: "/dashboard" | "/platform/overview" }) {
  const logo = <><span className="bizly-mark" aria-hidden="true">b.</span><span>bizly</span></>
  return home ? <Link to={home} className="bizly-brand" aria-label="Bizly home">{logo}</Link>
    : <div className="bizly-brand">{logo}</div>
}

export function WorkspaceIdentity({ platform, name, detail, logo }: {
  platform?: boolean; name: string; detail?: string; logo?: string | null
}) {
  return <div className="workspace-identity">
    <WorkspaceAvatar className="workspace-identity-avatar" logo={logo} icon={platform ? "layers" : "coffee"} />
    <div className="min-w-0"><strong className="truncate">{name}</strong>{detail && <small className="truncate">{detail}</small>}</div>
  </div>
}

export function WorkspaceAvatar({ className, logo, icon }: { className: string; logo?: string | null; icon: BizlyGlyph }) {
  return <Avatar className={className}>
    {logo && <AvatarImage src={logo} alt="" referrerPolicy="no-referrer" />}
    <AvatarFallback><BizlyIcon name={icon} /></AvatarFallback>
  </Avatar>
}

function WorkspaceDock({ account }: { account: WorkspaceAccount }) {
  const { toggleSidebar } = useSidebar()
  const platform = account.role_code === "SUPER_ADMIN"
  const ids = platform ? ["overview", "vendors", "plans"] : ["dashboard", "orders", "products", "cash"]
  const labels: Record<string, string> = { dashboard: "Home", products: "Catalog", cash: "Cash" }
  return <nav aria-label="Quick navigation" className="workspace-dock">
    {ids.map(id => {
      const page = (platform ? parentPages : vendorPages).find(item => item.id === id)
      return page && canOpenPage(account, page) && <Link key={id} to={page.path} activeOptions={{ exact: true, includeSearch: false }}>
        <BizlyIcon name={workspaceIcon(page)} /><span>{labels[id] ?? page.label}</span>
      </Link>
    })}
    <Button type="button" variant="ghost" onClick={toggleSidebar}><BizlyIcon name="menu" /><span>More</span></Button>
  </nav>
}

export function WorkspaceShell({ account, sidebar, children }: {
  account: WorkspaceAccount & { locations?: { name: string }[] }
  sidebar: ReactNode
  children: ReactNode
}) {
  return <SidebarProvider className="workspace-shell min-h-0"
    style={{ "--sidebar-width": "var(--workspace-sidebar-width)", "--sidebar-width-icon": "80px" } as CSSProperties}>
    {sidebar}
    <SidebarInset className="min-h-0 min-w-0">
      <WorkspaceHeader account={account} />
      <div className="workspace-scroll" data-scroll-restoration-id="workspace-content" tabIndex={0} role="region" aria-label="Workspace content">
        <div className="workspace-content">{children}</div>
      </div>
      <WorkspaceDock account={account} />
    </SidebarInset>
  </SidebarProvider>
}
