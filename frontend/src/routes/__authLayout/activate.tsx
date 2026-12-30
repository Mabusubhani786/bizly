import { toast } from "@/components/ui/toast"
import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { activateOwner, ApiError } from "@/lib/api"

export const Route = createFileRoute("/__authLayout/activate")({
  validateSearch: (search: Record<string, unknown>) => ({ token: typeof search.token === "string" ? search.token : "" }),
  component: Activate,
})

function Activate() {
  const { token } = Route.useSearch()
  const [customer, setCustomer] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const password = String(values.get("password") ?? "")
    if (password !== values.get("confirmation")) {
      setError("Passwords do not match.")
      return
    }
    setBusy(true)
    setError("")
    try {
      const result = await activateOwner(token, password)
      setCustomer(result.customer_code)
      toast.add({ title: "Account activated.", type: "success" })
    } catch (error) {
      toast.add({ title: error instanceof ApiError ? error.message : "Activation is unavailable. Please try again.", type: "error" })
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl leading-tight">Activate your workspace</h1>
      {customer ? <Link className="underline" to="/$customer_code/sign-in" params={{ customer_code: customer }}>Sign in to your workspace</Link>
        : token ? (
          <form onSubmit={submit}>
            <FieldGroup className="gap-3">
              <Field>
                <FieldLabel htmlFor="owner-password">Password</FieldLabel>
                <Input id="owner-password" placeholder="At least 8 characters" name="password" type="password" autoComplete="new-password" minLength={8} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="owner-confirmation">Confirm password</FieldLabel>
                <Input id="owner-confirmation" placeholder="Re-enter password" name="confirmation" type="password" autoComplete="new-password" minLength={8} required />
              </Field>
              {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
              <Button className="w-full" disabled={busy} type="submit">{busy ? "Activating…" : "Activate account"}</Button>
            </FieldGroup>
          </form>
        ) : <Alert variant="destructive"><AlertDescription>This activation link is incomplete.</AlertDescription></Alert>}
    </div>
  )
}
