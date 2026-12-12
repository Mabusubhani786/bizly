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

type Account = { role_code: string; permissions?: string[]; revenue_visible?: boolean }
export const parentPages: readonly WorkspacePage[] = parentConfig
export const vendorPages: readonly WorkspacePage[] = vendorConfig

export function canOpenPage(user: Account, page: WorkspacePage) {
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

export const workspaceIcon = (page: WorkspacePage) => icons[page.icon as keyof typeof icons] ?? Info
