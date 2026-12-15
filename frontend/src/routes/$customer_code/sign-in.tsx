import type { ReactNode } from "react"
import { Link, createFileRoute, redirect, useNavigate, useRouter, useRouterState } from "@tanstack/react-router"
import { Store } from "lucide-react"
import { SignInForm } from "@/components/auth/sign-in-form"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ApiError, signIn, verifyCustomerCode } from "@/lib/api"
import { isSessionLive, readSession } from "@/lib/session"

const verificationMessages = {
  missing: "The customer code is missing. Open the sign-in link provided by your vendor.",
  invalid: "This customer code is unavailable. Open the sign-in link provided by your vendor.",
  inactive: "Ask the vendor owner to activate this workspace before signing in.",
  unavailable: "Customer code verification is temporarily unavailable.",
} as const

type VerificationProblem = keyof typeof verificationMessages

function verificationProblem(error: unknown): VerificationProblem {
  if (error instanceof ApiError) {
    if (error.status === 400) return "missing"
    if (error.status === 404) return "invalid"
    if (error.status === 409) return "inactive"
  }
  return "unavailable"
}

export const Route = createFileRoute("/$customer_code/sign-in")({
  loader: async ({ params }) => {
    let customerCode: string
    try {
      ({ customer_code: customerCode } = await verifyCustomerCode(params.customer_code))
    } catch (error) {
      return { customerCode: params.customer_code, problem: verificationProblem(error) }
    }
    if (isSessionLive() && readSession()?.customer_code === customerCode) {
      throw redirect({ to: "/dashboard", replace: true })
    }
    return { customerCode, problem: null }
  },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: PendingSignIn,
  component: VendorSignIn,
})

function SignInLayout({ customerCode, children }: { customerCode: string; children: ReactNode }) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-4 sm:p-8">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border bg-card md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col justify-between gap-4 bg-sidebar p-5 text-sidebar-foreground sm:p-8 md:gap-20">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-sidebar-border">
              <Store className="size-5" aria-hidden />
            </span>
            <span className="text-2xl font-semibold tracking-tight">Bizly</span>
          </div>
          <dl className="min-w-0 border-t border-sidebar-border pt-4">
            <dt className="text-sm text-sidebar-muted">Customer code</dt>
            <dd className="mt-0.5 font-semibold wrap-anywhere sm:text-lg">{customerCode}</dd>
          </dl>
        </div>
        <div className="flex min-w-0 flex-col justify-center p-5 sm:p-8 md:min-h-112 md:p-12">
          {children}
        </div>
      </div>
    </main>
  )
}

function PendingSignIn() {
  const { customer_code } = Route.useParams()
  return (
    <SignInLayout customerCode={customer_code}>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Vendor sign-in</h1>
      <p role="status" className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner aria-hidden /> Checking customer code…
      </p>
    </SignInLayout>
  )
}

function VendorSignInError({ problem }: { problem: VerificationProblem }) {
  const router = useRouter()
  const pending = useRouterState({ select: state => state.isLoading })
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Vendor sign-in unavailable</h1>
      <Alert variant="destructive" className="mt-5"><AlertDescription>{verificationMessages[problem]}</AlertDescription></Alert>
      {problem === "unavailable" && (
        <Button variant="outline" className="mt-4 min-h-11 self-start" disabled={pending} onClick={() => void router.invalidate()}>
          {pending && <Spinner aria-hidden data-icon="inline-start" />} Try again
        </Button>
      )}
    </>
  )
}

function VendorSignIn() {
  const { customerCode, problem } = Route.useLoaderData()
  const navigate = useNavigate()

  if (problem) {
    return <SignInLayout customerCode={customerCode}><VendorSignInError problem={problem} /></SignInLayout>
  }

  return (
    <SignInLayout customerCode={customerCode}>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Vendor sign-in</h1>
      <div className="mt-6 [&_[data-slot=input-group]]:min-h-11 [&_input]:text-base sm:[&_input]:text-sm [&_input[name=identifier]]:min-h-11 [&_button[type=submit]]:min-h-11">
        <SignInForm key={customerCode} identifierPlaceholder="" authenticate={async (identifier, password) => {
          await signIn(identifier, password, customerCode)
          const bill = sessionStorage.getItem("bizly.pending-bill-code")
          sessionStorage.removeItem("bizly.pending-bill-code")
          if (bill && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bill)) {
            await navigate({ to: "/bill/$code", params: { code: bill }, replace: true })
          } else {
            await navigate({ to: "/dashboard", replace: true })
          }
        }} />
      </div>
      <Link to="/account-password" search={{ customer: customerCode, mode: "request" }}
        className="mt-3 flex min-h-11 w-fit items-center rounded text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">Forgot password?</Link>
    </SignInLayout>
  )
}
