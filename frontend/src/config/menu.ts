import {
  Home,
  Info,
  Settings,
  type LucideIcon,
} from "lucide-react"

export interface MenuItem {
  title: string
  to: string
  icon: LucideIcon
}

export const menuItems: MenuItem[] = [
  {
    title: "Home",
    to: "/home",
    icon: Home,
  },
  {
    title: "About",
    to: "/about",
    icon: Info,
  },
  {
    title: "Settings",
    to: "/settings",
    icon: Settings,
  },
]
