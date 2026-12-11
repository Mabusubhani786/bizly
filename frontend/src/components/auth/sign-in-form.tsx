import { useState } from "react"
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
import { ApiError } from "@/lib/api"

export function SignInForm({ authenticate }: { authenticate: (identifier: string, password: string) => Promise<void> }) {
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [revealed, setRevealed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!identifier.trim() || !password) {
      setError("Enter your email or username and password.")
      return
    }
    setPending(true)

    try {
      await authenticate(identifier, password)
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError && (caught.status === 401 || caught.status === 400)
          ? "Those credentials were not recognised."
          : caught instanceof ApiError && caught.status === 403
            ? "Sign-in access is unavailable."
            : "We could not sign you in. Please try again.",
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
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
          disabled={pending}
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
            disabled={pending}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="button"
              // aria-pressed, not just an icon swap: a screen reader user needs
              // to know the field is currently exposed.
              aria-pressed={revealed}
              aria-label={revealed ? "Hide password" : "Show password"}
              onClick={() => setRevealed((on) => !on)}
              disabled={pending}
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

      <Button type="submit" className="w-full" disabled={pending}>
        {/* motion-safe: a loader is the one animation here, and it is
            decoration on a state that is already announced by the disabled
            button — no reason to spin it for someone who asked for less motion. */}
        {pending && <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />}
        Sign in
      </Button>
    </form>
  )
}
