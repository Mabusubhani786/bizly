import { createFileRoute } from "@tanstack/react-router"
import { Alert, AlertDescription } from "@/components/ui/alert"

export const Route = createFileRoute("/__authLayout/validate")({
  component: VerifyEmail,
})

function VerifyEmail() {
  return <div className="flex flex-col gap-4">
    <h1 className="hospitality-heading">Verify your email</h1>
    <Alert>
      <AlertDescription>Open the activation or invitation link in your email to set your Bizly password.</AlertDescription>
    </Alert>
    <p className="text-sm text-muted-foreground">Ask your workspace administrator for a new invitation if your link has expired.</p>
  </div>
}
