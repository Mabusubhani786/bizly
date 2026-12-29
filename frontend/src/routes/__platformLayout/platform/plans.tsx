import { BizlyIcon } from "@/components/bizly-icon"
import { toast } from "@/components/ui/toast"
import { useState } from "react"
import { createFileRoute, stripSearchParams, useRouter, type SearchSchemaInput } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton, PlatformTabs } from "@/components/pages/platform-page-state"
import { WorkspaceSheet, WorkspaceSheetRoot } from "@/components/workspace-sheet"
import { SheetTrigger } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { Spinner } from "@/components/ui/spinner"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { ApiError, platformRequest, type PageInfo } from "@/lib/api"
import { WorkspaceSearch } from "@/components/workspace-search"
import { WorkspacePagination } from "@/components/workspace-pagination"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import type { PlatformPlan } from "@/lib/platform-types"

export const Route = createFileRoute("/__platformLayout/platform/plans")({
  staticData: { breadcrumb: "Plans" },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <PlatformPageSkeleton page="Plans" />,
  errorComponent: PlatformPageError,
  search: { middlewares: [stripSearchParams({ page: 1, q: "", status: "" })] },
  validateSearch: (search: { page?: unknown; q?: unknown; status?: unknown } & SearchSchemaInput) => ({
    q: typeof search.q === "string" ? search.q.slice(0, 150) : "",
    status: search.status === "active" || search.status === "retired" ? search.status : "",
    page: typeof search.page === "number" && Number.isSafeInteger(search.page) && search.page > 0 ? search.page : 1,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ abortController, deps }) => platformRequest<{ plans: PlatformPlan[]; pagination: PageInfo }>(
    `/plans?${new URLSearchParams({ page: String(deps.page), limit: "25", q: deps.q, status: deps.status })}`, { signal: abortController.signal }),
  component: Plans,
})

function Plans() {
  const { plans, pagination } = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const search = Route.useSearch()
  const router = useRouter()
  const [panel, setPanel] = useState<{ mode: "create" } | { mode: "view" | "edit"; plan: PlatformPlan } | null>(null)
  const [busy, setBusy] = useState(false)
  const plan = panel && panel.mode !== "create" ? panel.plan : null
  const viewing = panel?.mode === "view" && plan !== null

  function planRate(item: PlatformPlan) {
    if (item.price_minor === null || !item.price_currency) return "—"
    const format = new Intl.NumberFormat(undefined, { style: "currency", currency: item.price_currency })
    return format.format(item.price_minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2))
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setBusy(true)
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
      toast.add({ title: plan ? "Plan updated." : "Plan created.", type: "success" })
      await router.invalidate()
    } catch (failure) {
      toast.add({ title: failure instanceof ApiError ? failure.message : "The plan could not be saved.", type: "error" })
    } finally { setBusy(false) }
  }

  return (
    <WorkspaceSheetRoot open={panel !== null} busy={busy} onClose={() => setPanel(null)}>
      <PlatformTabs page="Plans" actions={
        <SheetTrigger render={<Button />} onClick={() => { setPanel({ mode: "create" }) }}>
          <BizlyIcon name="plus" aria-hidden data-icon="inline-start" /> Create plan
        </SheetTrigger>
      } />
      {panel && (
        <WorkspaceSheet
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
                ["Price", planRate(plan)],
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
                  <WorkspaceCombobox id="billing_period" name="billing_period" defaultValue={plan?.billing_period ?? "monthly"}
                    options={[{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }]} />
                </Field>
                <Field orientation="horizontal">
                  <Switch size="sm" id="plan-active" name="is_active" defaultChecked={plan?.is_active ?? true} />
                  <FieldLabel htmlFor="plan-active">Available for assignment</FieldLabel>
                </Field>
              </FieldGroup>
            </form>
          )}
        </WorkspaceSheet>
      )}
      <div className="mt-4"><WorkspaceSearch label="Search plans" query={search.q} placeholder="Plan name or code"
        onSearch={(q, fields) => void navigate({ search: { q, page: 1, status: String(fields.get("status") ?? "") } })}>
        <Field><FieldLabel htmlFor="plan-status-filter">Status</FieldLabel>
          <WorkspaceCombobox key={search.status} id="plan-status-filter" name="status" defaultValue={search.status}
            options={[{ value: "", label: "All statuses" }, { value: "active", label: "Active" }, { value: "retired", label: "Retired" }]} />
        </Field>
      </WorkspaceSearch></div>
      {plans.length > 0 ? <ul aria-label="Subscription plans" className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {plans.map(item => <li key={item.id} className="min-w-0">
          <Card className="h-full rounded-xl">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-[family-name:var(--hospitality-display)] text-2xl wrap-anywhere">{item.name}</h2>
                <Badge variant="status" data-status={item.is_active ? "active" : "retired"}>{item.is_active ? "Active" : "Retired"}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{item.code}</p>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="font-bold text-primary tabular-nums">{planRate(item)} <span className="text-sm font-normal text-muted-foreground">{item.billing_period}</span></p>
              <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm">
                <div><dt className="text-muted-foreground">Staff limit</dt><dd>{item.staff_limit}</dd></div>
                <div><dt className="text-muted-foreground">Location limit</dt><dd>{item.location_limit}</dd></div>
              </dl>
            </CardContent>
            <CardFooter className="mt-auto">
              <ButtonGroup aria-label={`Actions for ${item.name}`}>
                <SheetTrigger render={<Button size="sm" variant="outline" />} onClick={() => setPanel({ mode: "view", plan: item })}>View plan</SheetTrigger>
                <SheetTrigger render={<Button size="sm" variant="outline" />} onClick={() => setPanel({ mode: "edit", plan: item })}>Edit plan</SheetTrigger>
              </ButtonGroup>
            </CardFooter>
          </Card>
        </li>)}
      </ul> : <Empty><EmptyHeader><EmptyDescription>No plans yet.</EmptyDescription></EmptyHeader></Empty>}
      <WorkspacePagination pagination={pagination} onPageChange={page => void navigate({ search: { ...search, page } })} />
    </WorkspaceSheetRoot>
  )
}
