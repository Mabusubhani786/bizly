import { useState } from "react"
import { createFileRoute, useRouter } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
import { WorkspaceDrawer } from "@/components/pages/workspace-drawer"
import { Drawer, DrawerTrigger } from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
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
  const [panel, setPanel] = useState<{ mode: "create" } | { mode: "view" | "edit"; plan: PlatformPlan } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const plan = panel && panel.mode !== "create" ? panel.plan : null
  const viewing = panel?.mode === "view" && plan !== null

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
          location_limit: values.get("location_limit"), is_active: values.has("is_active"),
          billing_period: values.get("billing_period"), price_minor: values.get("price_minor") || null,
          price_currency: values.get("price_currency") || null,
        },
      })
      setPanel(null)
      setMessage(plan ? "Plan updated." : "Plan created.")
      await router.invalidate()
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "The plan could not be saved.")
    } finally { setBusy(false) }
  }

  return (
    <Drawer swipeDirection="right" open={panel !== null} onOpenChange={open => {
      if (!open && !busy) setPanel(null)
    }}>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Plans</h1>
        <DrawerTrigger render={<Button />} onClick={() => { setError(""); setPanel({ mode: "create" }) }}>Create plan</DrawerTrigger>
      </div>
      {message && <p className="text-sm" role="status">{message}</p>}
      {panel && (
        <WorkspaceDrawer
          title={viewing ? plan.name : plan ? `Edit ${plan.name}` : "Create plan"}
          description={viewing ? "Review pricing, limits, and availability." : "Set pricing, limits, and availability for this plan."}
          closeLabel={viewing ? "Close" : "Cancel"}
          busy={busy}
          actions={viewing
            ? <Button key="edit" type="button" onClick={() => setPanel({ mode: "edit", plan })}>Edit plan</Button>
            : <Button key="save" form="platform-plan-form" type="submit" disabled={busy}>
              {busy && <Spinner aria-hidden data-icon="inline-start" />}{busy ? "Saving…" : "Save plan"}
            </Button>}
        >
          {viewing ? (
            <dl className="grid grid-cols-2 gap-4">
              {[
                ["Plan code", plan.code],
                ["Availability", plan.is_active ? "Active" : "Retired"],
                ["Staff limit", plan.staff_limit],
                ["Location limit", plan.location_limit],
                ["Billing period", plan.billing_period],
                ["Price", plan.price_minor === null ? "—" : `${plan.price_minor} ${plan.price_currency ?? ""} minor units`],
              ].map(([label, value]) => (
                <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          ) : (
            <form id="platform-plan-form" key={plan?.id ?? "new"} onSubmit={submit}>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                {[
                  { key: "name", label: "Plan name", value: plan?.name ?? "", type: "text", required: true },
                  { key: "code", label: "Plan code", value: plan?.code ?? "", type: "text", required: true },
                  { key: "staff_limit", label: "Staff limit", value: plan?.staff_limit ?? 5, type: "number", min: 0, required: true },
                  { key: "location_limit", label: "Location limit", value: plan?.location_limit ?? 1, type: "number", min: 1, required: true },
                  { key: "price_minor", label: "Price in minor units", value: plan?.price_minor ?? "", type: "number", min: 0 },
                  { key: "price_currency", label: "Price currency", value: plan?.price_currency ?? "", type: "text" },
                ].map(field => (
                  <Field key={field.key}>
                    <FieldLabel htmlFor={field.key}>{field.label}</FieldLabel>
                    <Input id={field.key} name={field.key} type={field.type} min={field.min} required={field.required} defaultValue={field.value} />
                  </Field>
                ))}
                <Field>
                  <FieldLabel htmlFor="billing_period">Billing period</FieldLabel>
                  <NativeSelect className="w-full" id="billing_period" name="billing_period" defaultValue={plan?.billing_period ?? "monthly"}>
                    <NativeSelectOption value="monthly">Monthly</NativeSelectOption>
                    <NativeSelectOption value="yearly">Yearly</NativeSelectOption>
                  </NativeSelect>
                </Field>
                <Field orientation="horizontal">
                  <Checkbox id="plan-active" name="is_active" defaultChecked={plan?.is_active ?? true} />
                  <FieldLabel htmlFor="plan-active">Available for assignment</FieldLabel>
                </Field>
                {error && <Alert variant="destructive" className="sm:col-span-2"><AlertDescription>{error}</AlertDescription></Alert>}
              </FieldGroup>
            </form>
          )}
        </WorkspaceDrawer>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map(item => (
          <Card key={item.id}>
            <CardHeader>
              <CardTitle><h2>{item.name}</h2></CardTitle>
              <CardDescription>{item.is_active ? "Active" : "Retired"} · {item.billing_period}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-start gap-3">
              <p>{item.staff_limit} staff · {item.location_limit} locations</p>
              <div className="flex gap-2">
                <DrawerTrigger render={<Button variant="outline" />} onClick={() => { setError(""); setPanel({ mode: "view", plan: item }) }}>View plan</DrawerTrigger>
                <DrawerTrigger render={<Button variant="ghost" />} onClick={() => { setError(""); setPanel({ mode: "edit", plan: item }) }}>Edit plan</DrawerTrigger>
              </div>
            </CardContent>
          </Card>
        ))}
        {!plans.length && <Empty className="col-span-full"><EmptyHeader><EmptyDescription>No plans yet.</EmptyDescription></EmptyHeader></Empty>}
      </div>
    </Drawer>
  )
}
