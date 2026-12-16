import type { ReactNode } from "react"
import { Store } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"

export function AuthPage({ children }: { children: ReactNode }) {
  return <main className="flex min-h-svh items-center justify-center bg-background px-4 py-8">
    <div className="flex w-full max-w-[26rem] flex-col gap-5">
      <div className="flex items-center justify-center gap-2 text-lg font-semibold tracking-tight">
        <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
          <Store className="size-4" aria-hidden />
        </span>
        Bizly
      </div>
      <Card className="[--card-spacing:--spacing(6)]"><CardContent>{children}</CardContent></Card>
    </div>
  </main>
}
