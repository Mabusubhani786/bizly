import type { ReactNode } from "react"
import { AuthPage } from "@/components/auth/auth-page"
import { LoadingLayout, SkeletonFields } from "@/components/loading-layout"

export function SignInPage({ title, description, context, notice, children }: {
  title: string
  description?: string
  context?: ReactNode
  notice?: string
  children: ReactNode
}) {
  return <AuthPage cardClassName="sign-in-card">
    <header className="sign-in-heading">
      {context}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      {notice && <p role="status">{notice}</p>}
    </header>
    {children}
  </AuthPage>
}

export function SignInLoading({ label }: { label: string }) {
  return <LoadingLayout label={label}><SkeletonFields count={2} /></LoadingLayout>
}
