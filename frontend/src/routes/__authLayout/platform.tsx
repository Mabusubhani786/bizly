import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { SignInForm } from "@/components/auth/sign-in-form"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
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
  const [setupCode, setSetupCode] = useState("")
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-4xl leading-tight">Platform admin sign-in</h1>
      {checkFailed && <p role="status" className="text-sm text-muted-foreground">We couldn’t verify your session. You can try signing in again.</p>}
      <SignInForm extraFields={<Collapsible>
        <CollapsibleTrigger render={<Button variant="link" size="xs" />}>Set up or recover a passkey</CollapsibleTrigger>
        <CollapsibleContent>
          <Field className="mt-2"><FieldLabel htmlFor="platform-passkey-setup">Administrator setup code</FieldLabel>
            <Input id="platform-passkey-setup" type="password" autoComplete="off" maxLength={72}
              value={setupCode} onChange={event => setSetupCode(event.target.value)} />
          </Field>
        </CollapsibleContent>
      </Collapsible>} authenticate={async (identifier, password) => {
        await signInPlatform(identifier, password, setupCode)
        setSetupCode("")
        await navigate({ to: "/platform/overview", replace: true })
      }} />
    </div>
  )
}
