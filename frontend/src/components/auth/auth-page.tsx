import type { ReactNode } from "react"
import { BizlyBrand } from "@/components/workspace-shell"

export function AuthPage({ children }: { children: ReactNode }) {
  return <main className="hospitality-page hospitality-auth">
    <aside className="hospitality-feature hospitality-auth-art" aria-hidden="true">
      <BizlyBrand />
      <p className="auth-display">Bizly for hospitality</p>
      <p className="auth-description">Point of sale, stock and cash operations for food businesses.</p>
    </aside>
    <div className="hospitality-auth-box">
      <section className="auth-form-card grid gap-4 bg-card">
        <BizlyBrand />
        {children}
      </section>
    </div>
  </main>
}
