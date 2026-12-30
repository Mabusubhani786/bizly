import { BizlyIcon } from "@/components/bizly-icon"
import { toast } from "@/components/ui/toast"
import { useState, type ReactNode } from "react"
import { AlertCircle, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { ApiError } from "@/lib/api"

export function SignInForm({ authenticate, identifierPlaceholder = "Enter email or username", passwordPlaceholder = "Enter your password", passwordAction, extraFields }: {
  authenticate: (identifier: string, password: string) => Promise<void>
  identifierPlaceholder?: string
  passwordPlaceholder?: string
  passwordAction?: ReactNode
  extraFields?: ReactNode
}) {
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  // Chrome can ignore autocomplete="off" for saved sign-in credentials.
  const [identifierEditable, setIdentifierEditable] = useState(false)
  const [passwordEditable, setPasswordEditable] = useState(false)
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
      toast.add({ type: "error", title:
        caught instanceof ApiError && (caught.status === 401 || caught.status === 400)
          ? "Those credentials were not recognised."
          : caught instanceof ApiError && caught.status === 403
            ? "Sign-in access is unavailable."
            : "We could not sign you in. Please try again.",
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={onSubmit} autoComplete="off" noValidate>
      <FieldGroup className="gap-4">
        <Field data-disabled={pending}>
          <FieldLabel htmlFor="identifier" className="text-sm">
            Email or username
          </FieldLabel>
          <Input
            id="identifier"
            name="identifier"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            readOnly={!identifierEditable}
            onPointerDown={() => setIdentifierEditable(true)}
            onFocus={() => setIdentifierEditable(true)}
            placeholder={identifierPlaceholder}
            disabled={pending}
          />
        </Field>

        <Field data-disabled={pending}>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <FieldLabel htmlFor="password" className="text-sm">Password</FieldLabel>
            {passwordAction}
          </div>
          <InputGroup>
            <InputGroupInput
              id="password"
              name="password"
              type={revealed ? "text" : "password"}
              required
              value={password}
              placeholder={passwordPlaceholder}
              onChange={(event) => setPassword(event.target.value)}
              readOnly={!passwordEditable}
              onPointerDown={() => setPasswordEditable(true)}
              onFocus={() => setPasswordEditable(true)}
              disabled={pending}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="button"
                size="icon-sm"
                // aria-pressed, not just an icon swap: a screen reader user needs
                // to know the field is currently exposed.
                aria-pressed={revealed}
                aria-label={revealed ? "Hide password" : "Show password"}
                onClick={() => setRevealed((on) => !on)}
                disabled={pending}
              >
                {revealed ? (
                  <EyeOff aria-hidden />
                ) : (
                  <BizlyIcon name="eye" aria-hidden />
                )}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field>

        {extraFields}
        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Button type="submit" className="w-full" disabled={pending}>
          {pending && <Spinner className="motion-reduce:animate-none" data-icon="inline-start" aria-hidden="true" />}
          Sign in
        </Button>
      </FieldGroup>
    </form>
  )
}
