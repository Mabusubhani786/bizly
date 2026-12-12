import { useState } from "react"
import { createFileRoute, useRouter } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, platformRequest } from "@/lib/api"
import type { PlatformPlan } from "@/lib/platform-types"

export const Route = createFileRoute("/__platformLayout/platform/plans")({
  staticData: { breadcrumb: "Plans" },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <PlatformPageSkeleton page="Plans" />,
  errorComponent: PlatformPageError,
  loader: async ({ abortController }) => (await platformRequest<{ plans: PlatformPlan[] }>("/plans", { signal: abortController.signal })).plans,
  component: Plans,
})

function Plans() {
  const plans = Route.useLoaderData()
  const router = useRouter()
  const [selected, setSelected] = useState<PlatformPlan | "new" | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const plan = selected === "new" ? null : selected

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setBusy(true)
    setError("")
    setMessage("")
    try {
      await platformRequest(plan ? `/plans/${plan.id}` : "/plans", {
        method: plan ? "PATCH" : "POST",
        body: {
          code: values.get("code"), name: values.get("name"), staff_limit: values.get("staff_limit"),
          location_limit: values.get("location_limit"), is_active: values.get("is_active") === "on",
          billing_period: values.get("billing_period"), price_minor: values.get("price_minor") || null,
          price_currency: values.get("price_currency") || null,
        },
      })
      setSelected(null)
      setMessage(plan ? "Plan updated." : "Plan created.")
      await router.invalidate()
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "The plan could not be saved.")
    } finally { setBusy(false) }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Plans</h1>
        <Button onClick={() => { setError(""); setSelected("new") }}>Create plan</Button>
      </div>
      {message && <p className="text-sm" role="status">{message}</p>}
      {selected && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-4 font-semibold">{plan ? `Edit ${plan.name}` : "New plan"}</h2>
          <form key={plan?.id ?? "new"} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            {[
              { key: "name", label: "Plan name", value: plan?.name ?? "", type: "text", required: true },
              { key: "code", label: "Plan code", value: plan?.code ?? "", type: "text", required: true },
              { key: "staff_limit", label: "Staff limit", value: plan?.staff_limit ?? 5, type: "number", min: 0, required: true },
              { key: "location_limit", label: "Location limit", value: plan?.location_limit ?? 1, type: "number", min: 1, required: true },
              { key: "price_minor", label: "Price in minor units", value: plan?.price_minor ?? "", type: "number", min: 0 },
              { key: "price_currency", label: "Price currency", value: plan?.price_currency ?? "", type: "text" },
            ].map(field => <div className="grid gap-2" key={field.key}>
              <Label htmlFor={field.key}>{field.label}</Label>
              <Input id={field.key} name={field.key} type={field.type} min={field.min} required={field.required} defaultValue={field.value} />
            </div>)}
            <div className="grid gap-2">
              <Label htmlFor="billing_period">Billing period</Label>
              <select className="h-9 rounded-md border bg-background px-2 text-sm" id="billing_period" name="billing_period" defaultValue={plan?.billing_period ?? "monthly"}>
                <option value="monthly">Monthly</option><option value="yearly">Yearly</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={plan?.is_active ?? true} />Available for assignment</label>
            {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save plan"}</Button>
              <Button type="button" variant="outline" onClick={() => setSelected(null)}>Cancel</Button>
            </div>
          </form>
        </section>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map(item => <article key={item.id} className="space-y-3 rounded-lg border bg-card p-4">
          <h2 className="font-semibold">{item.name}</h2>
          <p className="text-sm text-muted-foreground">{item.is_active ? "Active" : "Retired"} · {item.billing_period}</p>
          <p className="text-sm">{item.staff_limit} staff · {item.location_limit} locations</p>
          <Button variant="outline" onClick={() => { setError(""); setSelected(item) }}>Edit plan</Button>
        </article>)}
        {!plans.length && <p className="text-sm text-muted-foreground">No plans yet.</p>}
      </div>
    </>
  )
}
