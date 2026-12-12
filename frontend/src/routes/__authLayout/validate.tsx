import { createFileRoute } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"

export const Route = createFileRoute("/__authLayout/validate")({
  component: RouteComponent,
})

/**
 * Email verification shell only — no verify/resend endpoint exists yet, so
 * neither action is wired up.
 *
 * `autoComplete="one-time-code"` plus `inputMode="numeric"` is what lets iOS and
 * Android offer the delivered code above the keyboard. `pattern="[0-9]*"` keeps
 * the numeric keypad on desktop browsers too. None of the three work with a
 * plain `type="text"`, which is why the field is a shadcn `Input` carrying
 * these attributes rather than a bare `<input>`.
 */
function RouteComponent() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-lg font-semibold tracking-tight">
          Verify your email
        </h1>
        <p className="text-sm text-muted-foreground">
          Enter the 6-digit code sent to your email.
        </p>
      </div>

      <form>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="code" className="text-sm">
              Verification code
            </FieldLabel>
            <Input
              id="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              placeholder="000000"
              maxLength={6}
              className="h-9 tracking-[0.3em]"
            />
          </Field>

          <Button type="submit" className="h-9 w-full">
            Verify
          </Button>
        </FieldGroup>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Didn&apos;t receive a code?{" "}
        <Button
          type="button"
          variant="link"
          className="h-auto p-0 align-baseline"
        >
          Resend
        </Button>
      </p>
    </div>
  )
}
