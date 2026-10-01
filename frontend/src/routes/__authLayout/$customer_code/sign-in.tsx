import { useState } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { AlertCircle, LogOut } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { SignInForm } from "@/components/auth/sign-in-form"
import { useCustomer } from "@/hooks/use-customer"
import {
  ApiError,
  clearTokens,
  me,
  revokeTokens,
} from "@/lib/api"

export const Route = createFileRoute("/__authLayout/$customer_code/sign-in")({
  component: RouteComponent,
})

function RouteComponent() {
  const { customer_code } = Route.useParams()
  const gate = useCustomer(customer_code)

  if (gate.phase === "loading") return <LoadingPanel />
  if (gate.phase === "invalid") return <InvalidPanel message={gate.message} />

  return <SignInScreen customerCode={customer_code} customer={gate.customer} />
}

/**
 * role="status" is the whole point here. Without it the skeleton swap to the
 * form is a silent DOM change: a screen reader user who lands on this URL hears
 * nothing and cannot tell whether the page is still working or finished. It
 * carries aria-live="polite", so the wait is announced without stealing focus.
 *
 * The block heights mirror the real screen (heading, subheading, two inputs,
 * button) so the swap does not shift the layout under a thumb mid-tap.
 */
function LoadingPanel() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-busy="true">
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-4 w-44" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
      <p className="text-center text-sm text-muted-foreground">Checking customer code…</p>
    </div>
  )
}

/**
 * The message used to render twice — once as muted body copy under the heading,
 * once inside the alert. A screen reader read it in full twice, and sighted
 * users saw the same sentence twice on a 4-inch column. The alert is now the
 * only place it appears.
 */
function InvalidPanel({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-center text-lg font-semibold tracking-tight">
        Customer not available
      </h1>
      {/* Not colour-alone: icon + text, so the failure survives a
          colour-blind reader and a forced-colours theme. */}
      <div
        role="alert"
        className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
      >
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{message}</span>
      </div>
      <Link to="/sign-in" className={buttonVariants({ variant: "outline" })}>
        Use a different code
      </Link>
    </div>
  )
}

function SignInScreen({
  customerCode,
  customer,
}: {
  customerCode: string
  customer: {
    business_name: string
    customer_code: string
    status: string
    is_read_only: boolean
    timezone: string
  }
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-lg font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          {customer.business_name} · {customerCode}
        </p>
      </div>

      {/* The tenant comes from the URL, never from what the form was posted. */}
      <SignInForm
        readOnly={customer.is_read_only}
        timeZone={customer.timezone}
        customerCode={customer.customer_code}
      />

      <SessionActions />
    </div>
  )
}

/**
 * Token lifecycle: report whether the access token is inside the refresh window,
 * and offer revoke. Both are opt-in buttons so an invalid session is visible and
 * recoverable instead of silently looping on 401.
 */
function SessionActions() {
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<string>) => {
    setBusy(true)
    setStatus(null)
    try {
      setStatus(await action())
    } catch (caught: unknown) {
      setStatus(
        caught instanceof ApiError && caught.status === 401
          ? "No valid session."
          : "Something went wrong. Please try again.",
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const session = await me()
              return session.needs_refresh
                ? "Session valid — refresh due within 5 minutes."
                : `Session valid — ${Math.round(session.access_expires_in / 60)} min left.`
            })
          }
        >
          Check session
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const result = await revokeTokens()
              clearTokens()
              return `Signed out. Revoked ${result.revoked_sessions} session(s).`
            })
          }
        >
          <LogOut className="size-4" aria-hidden />
          Revoke
        </Button>
      </div>
      {/* role="status": pressing "Check session" replaced this text with no
          announcement at all, so the answer existed only for sighted users. */}
      {status && (
        <p role="status" className="text-center text-sm text-muted-foreground">
          {status}
        </p>
      )}
    </div>
  )
}
