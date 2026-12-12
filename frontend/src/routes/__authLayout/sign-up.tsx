import { Link, createFileRoute } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"

export const Route = createFileRoute("/__authLayout/sign-up")({
  component: RouteComponent,
})

/**
 * Sign-up shell only — there is no sign-up endpoint yet, so the form has no
 * `onSubmit` and the button is a placeholder.
 *
 * `autoComplete` is set per field rather than reusing the sign-in form's
 * `username`/`current-password` pair: these are brand-new credentials, and
 * password managers key off the exact tokens to decide whether to offer to
 * generate and save a new password.
 */
function RouteComponent() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-lg font-semibold tracking-tight">Sign up</h1>
        <p className="text-sm text-muted-foreground">
          Create an account to get started.
        </p>
      </div>

      <form>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="name" className="text-sm">
              Name
            </FieldLabel>
            <Input
              id="name"
              type="text"
              placeholder="John Doe"
              autoComplete="name"
              className="h-9"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="email" className="text-sm">
              Email
            </FieldLabel>
            <Input
              id="email"
              type="email"
              placeholder="m@example.com"
              autoComplete="email"
              className="h-9"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="password" className="text-sm">
              Password
            </FieldLabel>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              className="h-9"
            />
          </Field>

          <Button type="submit" className="h-9 w-full">
            Sign up
          </Button>
        </FieldGroup>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          to="/sign-in"
          className="underline underline-offset-4 hover:text-primary"
        >
          Sign in
        </Link>
      </p>
    </div>
  )
}
