import { BizlyIcon } from "@/components/bizly-icon"
import type { ReactNode } from "react"
import { Link, createFileRoute, redirect, useNavigate, useRouter, useRouterState } from "@tanstack/react-router"
import { SignInLoading, SignInPage } from "@/components/auth/sign-in-page"
import { SignInForm } from "@/components/auth/sign-in-form"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/buttonVariants"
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

function VendorSignInPage({ customerCode, children, unavailable }: {
  customerCode: string; children: ReactNode; unavailable?: boolean
}) {
  return <SignInPage title={unavailable ? "Vendor sign-in unavailable" : "Vendor sign-in"}
    description={unavailable ? undefined : "Sign in to your vendor workspace."}
    context={<Badge variant="secondary" className="mb-3 max-w-full">
      <BizlyIcon name="pin" data-icon="inline-start" aria-hidden />
      <span className="truncate">{customerCode}</span>
    </Badge>}>
    {children}
  </SignInPage>
}

function PendingSignIn() {
  const { customer_code } = Route.useParams()
  return <VendorSignInPage customerCode={customer_code}>
    <SignInLoading label="Checking customer code" />
  </VendorSignInPage>
}

function VendorSignInError({ problem }: { problem: VerificationProblem }) {
  const router = useRouter()
  const pending = useRouterState({ select: state => state.isLoading })
  return (
    <>
      <Alert variant="destructive"><AlertDescription>{verificationMessages[problem]}</AlertDescription></Alert>
      {problem === "unavailable" && (
        <Button variant="outline" className="mt-4 self-start" disabled={pending} onClick={() => void router.invalidate()}>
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
    return <VendorSignInPage customerCode={customerCode} unavailable>
      <VendorSignInError problem={problem} />
    </VendorSignInPage>
  }

  return (
    <VendorSignInPage customerCode={customerCode}>
      <SignInForm key={customerCode} passwordAction={
        <Link to="/account-password" search={{ customer: customerCode, mode: "request" }}
          className={buttonVariants({ variant: "link", size: "sm", className: "sign-in-password-action" })}>Forgot password?</Link>
      } authenticate={async (identifier, password) => {
        await signIn(identifier, password, customerCode)
        const bill = sessionStorage.getItem("bizly.pending-bill-code")
        sessionStorage.removeItem("bizly.pending-bill-code")
        if (bill && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bill)) {
          await navigate({ to: "/bill/$code", params: { code: bill }, replace: true })
        } else {
          await navigate({ to: "/dashboard", replace: true })
        }
      }} />
    </VendorSignInPage>
  )
}
