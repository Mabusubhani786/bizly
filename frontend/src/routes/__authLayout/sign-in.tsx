import { Link, createFileRoute } from "@tanstack/react-router"
import { SignInForm } from "@/components/auth/sign-in-form"

export const Route = createFileRoute("/__authLayout/sign-in")({
  component: RouteComponent,
})

/**
 * Sign-in without a tenant in the URL.
 *
 * This used to be a hand-rolled copy of the credential fields with no
 * `onSubmit`, no API call and no error state — a mockup that looked alive and
 * did nothing. It now renders the same `SignInForm` as
 * `/{customer_code}/sign-in`, so both screens share one implementation.
 *
 * Signing in here is legitimate without a code: `user_name` and `email` are
 * unique platform-wide, so the backend resolves the user from the identifier
 * alone. `customer_code` gates the *tenant*, not the credentials.
 *
 * ponytail: no tenant banner here, because no tenant was resolved. A vendor who
 * lands on the wrong code gets the same experience either way. Add a code lookup
 * (`validateCustomerCode` already exists) if you want this screen to recover the
 * tenant instead of ignoring it.
 */
function RouteComponent() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-lg font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          Enter your email or username to continue.
        </p>
      </div>

      <SignInForm />

      <p className="text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link to="/sign-up" className="underline underline-offset-4 hover:text-foreground">
          Sign up
        </Link>
      </p>
    </div>
  )
}
