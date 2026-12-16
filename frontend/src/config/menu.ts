import {
  Bell, Building2, ChartColumn, CircleAlert, FileUp, Gauge, History, Home, Info, Layers, MapPin, Package,
  Receipt, Settings, ShoppingBag, Smartphone, Users, Utensils, Wallet, Warehouse,
} from "lucide-react"
import parentConfig from "./parent-pages.json"
import vendorConfig from "./vendor-pages.json"

const icons = {
  bell: Bell, building: Building2, chart: ChartColumn, dashboard: Gauge, history: History,
  home: Home, info: Info, layers: Layers, location: MapPin, products: Package, receipt: Receipt,
  settings: Settings, orders: ShoppingBag, users: Users, menu: Utensils, warehouse: Warehouse,
  cash: Wallet, device: Smartphone, upload: FileUp, exception: CircleAlert,
}

export interface WorkspacePage {
  id: string
  label: string
  path: string
  icon: string
  roles: string[]
  hidden?: boolean
  nested?: boolean
  staffPermission?: string
  staffRevenueVisibility?: boolean
}

export type WorkspaceAccount = { role_code: string; permissions?: string[]; revenue_visible?: boolean }
type WorkspaceMenuGroup = Pick<WorkspacePage, "id" | "label" | "icon"> & { children: readonly WorkspacePage[] }
type WorkspaceMenuItem = WorkspacePage | WorkspaceMenuGroup

const vendorMenu: readonly WorkspaceMenuItem[] = vendorConfig.navigation
export const parentPages: readonly WorkspacePage[] = parentConfig
export const vendorPages = vendorMenu.flatMap(item => "children" in item ? item.children : [item])
export const settingsTabs = vendorConfig.settingsTabs

export function vendorNavigation(account: WorkspaceAccount) {
  const visible = (page: WorkspacePage) => !page.hidden && canOpenPage(account, page)
  return vendorMenu.flatMap<WorkspaceMenuItem>(item => {
    if (!("children" in item)) return visible(item) ? [item] : []
    const children = item.children.filter(visible)
    return children.length ? [{ ...item, children }] : []
  })
}

export function vendorTabs(account: WorkspaceAccount, page: WorkspacePage) {
  const group = vendorNavigation(account).find(item => "children" in item && item.children.some(child => child.id === page.id))
  return group && "children" in group
    ? { navigationLabel: group.label, pages: group.children }
    : {}
}

export function canOpenPage(user: WorkspaceAccount, page: WorkspacePage) {
  if (page.roles.includes(user.role_code)) return true
  return user.role_code === "VENDOR_STAFF" && (
    Boolean(page.staffRevenueVisibility && user.revenue_visible) ||
    Boolean(page.staffPermission && user.permissions?.some(permission =>
      permission === page.staffPermission || permission === `tenant.${page.staffPermission}`,
    ))
  )
}

export function workspacePage(pages: readonly WorkspacePage[], pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/"
  return pages.find(page => path === page.path || (page.nested && path.startsWith(page.path + "/")))
}

export const workspaceIcon = (item: Pick<WorkspacePage, "icon">) => icons[item.icon as keyof typeof icons] ?? Info
