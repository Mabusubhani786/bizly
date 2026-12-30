import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { SignInForm } from "@/components/auth/sign-in-form"
import { SignInLoading, SignInPage } from "@/components/auth/sign-in-page"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { readPlatformAccount, signInPlatform } from "@/lib/api"

const title = "Platform admin sign-in"
const description = "Enter your credentials to access the admin console."

export const Route = createFileRoute("/__authLayout/platform")({
  beforeLoad: async () => {
    const session = await readPlatformAccount().then(
      (account) => ({ account, checkFailed: false }),
      () => ({ account: null, checkFailed: true }),
    )
    if (session.account) throw redirect({ to: "/platform/overview" })
    return { checkFailed: session.checkFailed }
  },
  pendingComponent: () => <SignInPage title={title} description={description}>
    <SignInLoading label="Loading platform sign-in" />
  </SignInPage>,
  component: PlatformSignIn,
})

function PlatformSignIn() {
  const navigate = useNavigate()
  const { checkFailed } = Route.useRouteContext()
  return (
    <SignInPage title={title} description={description}
      notice={checkFailed ? "We couldn’t verify your session. You can try signing in again." : undefined}>
      <Collapsible>
        <SignInForm passwordAction={<CollapsibleTrigger className="sign-in-password-action" render={<Button variant="link" size="sm" />}>Forgot password?</CollapsibleTrigger>}
          extraFields={<CollapsibleContent className="sign-in-help">
            <p>Contact your deployment administrator to reset your platform password.</p>
          </CollapsibleContent>}
          authenticate={async (identifier, password) => {
            await signInPlatform(identifier, password)
            await navigate({ to: "/platform/overview", replace: true })
          }} />
      </Collapsible>
    </SignInPage>
  )
}
