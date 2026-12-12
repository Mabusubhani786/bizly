import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
    } catch (error) {
      setError(error instanceof ApiError ? error.message : "Activation is unavailable. Please try again.")
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-5">
      <h1 className="text-lg font-semibold">Activate your workspace</h1>
      {customer ? <Link className="underline" to="/$customer_code/sign-in" params={{ customer_code: customer }}>Sign in to your workspace</Link>
        : token ? (
          <form className="grid gap-3" onSubmit={submit}>
            <Label htmlFor="owner-password">Password</Label>
            <Input id="owner-password" name="password" type="password" autoComplete="new-password" minLength={8} required />
            <Label htmlFor="owner-confirmation">Confirm password</Label>
            <Input id="owner-confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={8} required />
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <Button disabled={busy} type="submit">{busy ? "Activating…" : "Activate account"}</Button>
          </form>
        ) : <p role="alert">This activation link is incomplete.</p>}
    </div>
  )
}
