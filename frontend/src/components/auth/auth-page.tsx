import type { ReactNode } from "react"
import { Card } from "@/components/ui/card"
import { BizlyBrand } from "@/components/workspace-shell"

export function AuthPage({ children }: { children: ReactNode }) {
  return <main className="hospitality-page hospitality-auth">
    <aside className="hospitality-feature hospitality-auth-art" aria-hidden="true">
      <BizlyBrand />
      <p className="auth-display">Bizly for hospitality</p>
      <p className="auth-description">Point of sale, stock and cash operations for food businesses.</p>
    </aside>
    <div className="hospitality-auth-box">
      <Card className="auth-form-card grid gap-4 ring-0">
        <BizlyBrand />
        {children}
      </Card>
    </div>
  </main>
}
