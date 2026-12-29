import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { BizlyIcon } from "@/components/bizly-icon"

export function HospitalityFeature({ title, description, actions, artwork, context, aside }: {
  title: string
  description?: string
  actions?: ReactNode
  artwork?: "dashboard" | "menu" | "platform"
  context?: ReactNode
  aside?: ReactNode
}) {
  return <section className={cn("hospitality-feature",
    artwork === "dashboard" && "hospitality-dashboard-art",
    artwork === "menu" && "hospitality-menu-art",
    artwork === "platform" && "hospitality-platform-art")}>
    <div className="hospitality-feature-copy">
      {artwork === "platform" && <div className="hospitality-hero-label"><BizlyIcon name="shield" />Platform administration</div>}
      {context}
      <h1 className="hospitality-heading font-[family-name:var(--hospitality-display)] wrap-anywhere">{title}</h1>
      {description && <p className="wrap-anywhere">{description}</p>}
      {actions && <div className="hospitality-feature-actions flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {artwork === "platform" && <div className="platform-orb" aria-hidden="true">
      <span className="platform-orb-track" /><span className="platform-orb-icon"><BizlyIcon name="layers" /></span>
    </div>}
    {aside}
  </section>
}
