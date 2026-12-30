import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export function WorkspaceFormSection({ title, muted, children }: { title: string; muted?: boolean; children: ReactNode }) {
  return <section aria-label={title} className={cn("flex flex-col gap-2 border-b px-3.5 py-2.5 last:border-b-0", muted && "bg-muted/35")}>
    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
    {children}
  </section>
}
