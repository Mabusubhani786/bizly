import { toast } from "@/components/ui/toast"
import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { AuthPage } from "@/components/auth/auth-page"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ApiError, changeAccountPassword, requestVendorPasswordReset, saveVendorAccountPassword } from "@/lib/api"
import { clearSession, readSession } from "@/lib/session"

export const Route = createFileRoute("/account-password")({
  validateSearch: (search: Record<string, unknown>) => ({
    customer: typeof search.customer === "string" ? search.customer : "",
    mode: search.mode === "reset" || search.mode === "invite" || search.mode === "change" ? search.mode : "request",
  }),
  component: AccountPassword,
})

function AccountPassword() {
  const { customer, mode } = Route.useSearch()
  const [workspace, setWorkspace] = useState(customer || readSession()?.decode_token.organization_code || "")
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState("")
  const request = mode === "request"
  const changing = mode === "change"
  const title = request ? "Reset your password" : changing ? "Change your password" : mode === "invite" ? "Join your workspace" : "Set a new password"

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = String(form.get("password") ?? "")
    if (!request && password !== form.get("confirmation")) { setError("Passwords do not match."); return }
    setError("")
    setBusy(true)
    try {
      if (request) {
        await requestVendorPasswordReset(workspace.trim(), String(form.get("email")))
        toast.add({ title: "If this account can be reset, an email will be sent.", type: "info" })
      } else {
        if (changing) {
          await changeAccountPassword(String(form.get("current")), password)
          clearSession()
        } else {
          await saveVendorAccountPassword(workspace.trim(), window.location.hash.slice(1), password, mode === "invite")
          window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
        }
        toast.add({ title: "Password saved.", description: "Sign in with your new password.", type: "success" })
      }
      setSubmitted(true)
    } catch (failure) {
      toast.add({ title: failure instanceof ApiError ? failure.message : "The request could not be completed.", type: "error" })
    } finally { setBusy(false) }
  }

  return <AuthPage>
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-4xl leading-tight">{title}</h1>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!submitted && <form onSubmit={submit} className="space-y-4">
        {!changing && <Field><FieldLabel htmlFor="account-customer">Customer code</FieldLabel>
          <Input id="account-customer" placeholder="Enter customer code" value={workspace} onChange={event => setWorkspace(event.target.value)} required />
        </Field>}
        {request ? <Field><FieldLabel htmlFor="account-email">Email</FieldLabel>
          <Input id="account-email" placeholder="name@example.com" name="email" type="email" autoComplete="email" required />
        </Field> : <>
          {changing && <Field><FieldLabel htmlFor="account-current">Current password</FieldLabel>
            <Input id="account-current" placeholder="Enter current password" name="current" type="password" autoComplete="current-password" required />
          </Field>}
          <Field><FieldLabel htmlFor="account-new">New password</FieldLabel>
            <Input id="account-new" placeholder="At least 8 characters" name="password" type="password" minLength={8} autoComplete="new-password" required />
          </Field>
          <Field><FieldLabel htmlFor="account-confirmation">Confirm password</FieldLabel>
            <Input id="account-confirmation" placeholder="Re-enter new password" name="confirmation" type="password" minLength={8} autoComplete="new-password" required />
          </Field>
        </>}
        <Button type="submit" className="w-full" disabled={busy}>{request ? "Send reset link" : "Save password"}</Button>
      </form>}
      {workspace.trim() && <Link to="/$customer_code/sign-in" params={{ customer_code: workspace.trim() }} className="underline">Sign in</Link>}
    </div>
  </AuthPage>
}
