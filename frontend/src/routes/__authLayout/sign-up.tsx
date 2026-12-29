import { createFileRoute } from "@tanstack/react-router"
import { Alert, AlertDescription } from "@/components/ui/alert"

export const Route = createFileRoute("/__authLayout/sign-up")({
  component: SignUp,
})

function SignUp() {
  return <div className="flex flex-col gap-4">
    <h1 className="hospitality-heading">Sign up</h1>
    <Alert>
      <AlertDescription>Vendor accounts are created by invitation. Open the activation or staff invitation link sent to you.</AlertDescription>
    </Alert>
    <p className="text-sm text-muted-foreground">Already have an account? Use the organization sign-in link provided by your vendor.</p>
  </div>
}
