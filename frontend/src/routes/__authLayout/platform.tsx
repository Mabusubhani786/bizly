import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { SignInForm } from "@/components/auth/sign-in-form"
import { readPlatformAccount, signInPlatform } from "@/lib/api"

export const Route = createFileRoute("/__authLayout/platform")({
  beforeLoad: async () => {
    const session = await readPlatformAccount().then(
      (account) => ({ account, checkFailed: false }),
      () => ({ account: null, checkFailed: true }),
    )
    if (session.account) throw redirect({ to: "/platform/overview" })
    return { checkFailed: session.checkFailed }
  },
  component: PlatformSignIn,
})

function PlatformSignIn() {
  const navigate = useNavigate()
  const { checkFailed } = Route.useRouteContext()
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-center text-lg font-semibold tracking-tight">Platform admin sign-in</h1>
      {checkFailed && <p role="status" className="text-sm text-muted-foreground">We couldn’t verify your session. You can try signing in again.</p>}
      <SignInForm authenticate={async (identifier, password) => {
        await signInPlatform(identifier, password)
        await navigate({ to: "/platform/overview", replace: true })
      }} />
    </div>
  )
}
