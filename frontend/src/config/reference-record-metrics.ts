import type { BizlyGlyph } from "@/components/bizly-icon"

type RecordMetric = readonly [key: string, label: string, icon: BizlyGlyph, detail?: string]

export const referenceMetrics: Record<string, readonly RecordMetric[]> = {
  products: [["total", "Products", "box"], ["available", "Available", "check"], ["tracked", "Tracked stock", "layers"]],
  categories: [["total", "Categories", "layers"], ["active", "Active", "check"], ["linked", "Linked products", "box"]],
  menus: [["total", "Menus", "receipt"], ["published", "Published", "check"], ["drafts", "Drafts", "clock"]],
  pricing: [["total", "Rules", "chart"], ["active", "Active", "check"], ["automatic", "Automatic", "refresh"]],
  staff: [["total", "Team members", "users"], ["active", "Active", "check"], ["invited", "Invited", "clock"]],
  locations: [["total", "Locations", "pin"], ["active", "Active", "check"], ["default", "Default", "shield"]],
  devices: [["total", "Registered browsers", "grid"], ["ready", "Ready", "check"], ["pending", "Needs approval", "clock"]],
  reconciliation: [["total", "Exceptions", "receipt"], ["held", "Held", "clock"], ["reviewed", "Reviewed", "check"]],
  inventory: [
    ["tracked", "Tracked products", "box", "Products with inventory tracking"],
    ["on_hand", "On-hand units", "layers", "Across accessible locations"],
    ["low", "Low stock", "clock", "Below configured threshold"],
    ["empty", "Out of stock", "bag", "Needs replenishment"],
  ],
}

export const referenceDescriptions: Record<string, string> = {
  orders: "Take orders, record external payments, and manage sales.",
  products: "Manage the catalog, availability, and inventory tracking.",
  categories: "Organize the products used in menus and orders.",
  menus: "Build and publish customer-facing menus and checkout schedules.",
  pricing: "Configure discounts, taxes and charges applied at checkout.",
  inventory: "Review stock balances and connected order movement.",
  cash: "Manage drawers, browser preparation and shift reconciliation.",
  analytics: "Sales, order activity and performance by location.",
  notifications: "Your workspace updates and reminders.",
  imports: "Validate and import your catalog and stock counts in order.",
}
