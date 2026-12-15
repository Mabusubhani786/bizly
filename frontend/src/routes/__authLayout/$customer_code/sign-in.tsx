import { Alert, AlertDescription } from "@/components/ui/alert"
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router"
import { SignInForm } from "@/components/auth/sign-in-form"
import { ApiError, signIn, verifyCustomerCode } from "@/lib/api"

export const Route = createFileRoute("/__authLayout/$customer_code/sign-in")({
  loader: ({ params }) => verifyCustomerCode(params.customer_code),
  component: RouteComponent,
  errorComponent: ({ error }) => (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold">Customer code verification</h1>
      <Alert variant="destructive"><AlertDescription>
        {verificationError(error)}
      </AlertDescription></Alert>
      <ChangeCustomerCode />
    </div>
  ),
})

function ChangeCustomerCode() {
  return (
    <Link to="/sign-in" className="text-center text-sm underline underline-offset-4">
      Use a different customer code
    </Link>
  )
}

function verificationError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 409) return "This customer code is registered. Ask the vendor owner to activate the account before signing in."
    if (error.status === 400 || error.status === 404) return "This customer code is unavailable."
  }
  return "We could not verify your customer code. Please try again."
}

function RouteComponent() {
  const { customer_code: customerCode } = Route.useLoaderData()
  const navigate = useNavigate()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-lg font-semibold tracking-tight">Vendor sign-in</h1>
        <p className="text-sm text-muted-foreground">Customer code {customerCode}</p>
      </div>
      <SignInForm key={customerCode} authenticate={async (identifier, password) => {
        await signIn(identifier, password, customerCode)
        const bill = sessionStorage.getItem("bizly.pending-bill-code")
        sessionStorage.removeItem("bizly.pending-bill-code")
        if (bill && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bill)) {
          await navigate({ to: "/bill/$code", params: { code: bill }, replace: true })
        } else await navigate({ to: "/dashboard", replace: true })
      }} />
      <Link to="/account-password" search={{ customer: customerCode, mode: "request" }}
        className="text-center text-sm underline underline-offset-4">Forgot password?</Link>
      <ChangeCustomerCode />
    </div>
  )
}
