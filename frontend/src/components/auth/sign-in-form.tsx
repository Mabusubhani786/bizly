import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { ApiError, refreshTokens, saveTokens, signIn } from "@/lib/api"
import { needsRefresh, readSession } from "@/lib/session"

/**
 * The credentials form, shared by every sign-in screen.
 *
 * Extracted from the route so there is one implementation: the old `/sign-in`
 * page hand-rolled a second, non-functional copy of these fields while
 * `/{customer_code}/sign-in` had a working one. Two copies meant two places to
 * fix every auth change — and the copy nobody wired up was the one users hit.
 *
 * Callers own their own heading and context line; this owns only the fields,
 * the submit, and the failure states.
 *
 * `timeZone` is the tenant's zone, supplied by the `/{customer_code}` caller from
 * `Customer.timezone`. Omit it on plain `/sign-in`, where there is no tenant yet
 * and the browser's zone is used instead. Display only — see `session.ts`.
 */
export function SignInForm({
  readOnly = false,
  timeZone,
  customerCode,
}: {
  readOnly?: boolean
  timeZone?: string
  /** The organization code supplied by an organization-specific route. */
  customerCode?: string
}) {
  const [enteredCode, setEnteredCode] = useState("")
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [revealed, setRevealed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const navigate = useNavigate()

  /** A read-only tenant can authenticate but must not be able to change data. */
  const blocked = readOnly

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    const organizationCode = (customerCode ?? enteredCode).trim()
    if (!organizationCode) {
      setError("Enter your organization code.")
      return
    }
    setPending(true)

    try {
      const tokens = await signIn(identifier.trim(), password, organizationCode)

      // A token we cannot decode is not a session. Report it rather than
      // navigating into an app that has nothing to authenticate with.
      if (!saveTokens(tokens, { timeZone, customerCode: organizationCode })) {
        setError("We could not start your session. Please try again.")
        return
      }

      // The access token is already inside the refresh window when it has less
      // life left than the window the backend asks us to refresh in. Right after
      // sign-in that is 3600 vs 300, so this is normally false — it matters on a
      // resumed session or a short-lived token.
      const session = readSession()
      if (session && needsRefresh(session)) {
        try {
          // Carry the tenant and zone across. A refresh response carries only
          // tokens, so rebuilding from them alone would blank `customer_code` and
          // drop the session back to the browser's timezone.
          saveTokens(await refreshTokens(), {
            timeZone: session.time_zone,
            customerCode: session.customer_code,
          })
        } catch {
          // The access token is still valid; a failed pre-emptive refresh is not
          // a reason to block the user in.
        }
      }

      await navigate({ to: "/home" })
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError && (caught.status === 401 || caught.status === 400)
          ? "Those credentials were not recognised."
          : "We could not sign you in. Please try again.",
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
      {!customerCode && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="organization-code" className="text-sm">
            Organization code
          </Label>
          <Input
            id="organization-code"
            name="organization_code"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={enteredCode}
            onChange={(event) => setEnteredCode(event.target.value)}
            disabled={pending || blocked}
          />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="identifier" className="text-sm">
          Email or username
        </Label>
        <Input
          id="identifier"
          name="identifier"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          placeholder="bizly"
          disabled={pending || blocked}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password" className="text-sm">
          Password
        </Label>
        <InputGroup>
          <InputGroupInput
            id="password"
            name="password"
            // Toggled, never forced to one state: `autocomplete` and paste stay
            // available either way, which is what password managers need.
            type={revealed ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={pending || blocked}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="button"
              // aria-pressed, not just an icon swap: a screen reader user needs
              // to know the field is currently exposed.
              aria-pressed={revealed}
              aria-label={revealed ? "Hide password" : "Show password"}
              onClick={() => setRevealed((on) => !on)}
              disabled={pending || blocked}
            >
              {revealed ? (
                <EyeOff className="size-4" aria-hidden />
              ) : (
                <Eye className="size-4" aria-hidden />
              )}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>

      {error && (
        // Icon plus text, not colour alone, so the failure is not invisible to a
        // colour-blind user or in a forced-colours theme.
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <Button type="submit" className="w-full" disabled={pending || blocked}>
        {/* motion-safe: a loader is the one animation here, and it is
            decoration on a state that is already announced by the disabled
            button — no reason to spin it for someone who asked for less motion. */}
        {pending && <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />}
        Sign in
      </Button>

      {blocked && (
        <p className="text-center text-sm text-muted-foreground">
          This account is read-only. Contact your administrator to make changes.
        </p>
      )}
    </form>
  )
}
