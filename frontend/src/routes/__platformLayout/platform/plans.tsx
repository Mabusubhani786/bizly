import { BizlyIcon } from "@/components/bizly-icon"
import { toast } from "@/components/ui/toast"
import { useState, type FormEvent } from "react"
import { Tag } from "lucide-react"
import { WorkspaceFormSection } from "@/components/pages/workspace-form-section"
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
import { WorkspaceSelect } from "@/components/workspace-combobox"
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

function formatPlanRate(minor: number | null, currency: string | null) {
  if (minor === null || !currency || !/^[A-Z]{3}$/.test(currency) || !Number.isSafeInteger(minor) || minor < 0) return "—"
  const format = new Intl.NumberFormat(undefined, { style: "currency", currency })
  return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2))
}

function PlanForm({ plan, submit }: { plan: PlatformPlan | null; submit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [values, setValues] = useState({
    name: plan?.name ?? "", code: plan?.code ?? "",
    staff_limit: String(plan?.staff_limit ?? ""), location_limit: String(plan?.location_limit ?? ""),
    price_minor: String(plan?.price_minor ?? ""), price_currency: plan?.price_currency ?? "",
  })
  const [period, setPeriod] = useState<PlatformPlan["billing_period"] | "">(plan?.billing_period ?? "")
  const [available, setAvailable] = useState(plan?.is_active ?? false)
  const price = formatPlanRate(values.price_minor === "" ? null : Number(values.price_minor), values.price_currency.trim().toUpperCase())

  function field(key: keyof typeof values, label: string, { placeholder, ...options }: {
    min?: number; required?: boolean; placeholder: string; maxLength?: number
  }) {
    return <Field>
      <FieldLabel htmlFor={key}>{label}</FieldLabel>
      <Input id={key} name={key} type={options.min === undefined ? "text" : "number"} placeholder={placeholder}
        value={values[key]} onChange={event => setValues({ ...values, [key]: event.target.value })} {...options} />
    </Field>
  }

  const fields = "grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2"
  return <form id="platform-plan-form" onSubmit={submit}>
    <WorkspaceFormSection title="Plan identity">
      <FieldGroup className={fields}>
        {field("name", "Plan name", { required: true, placeholder: "e.g. Starter", maxLength: 150 })}
        {field("code", "Plan code", { required: true, placeholder: "starter_monthly", maxLength: 24 })}
      </FieldGroup>
    </WorkspaceFormSection>
    <WorkspaceFormSection title="Capacity & limits" muted>
      <FieldGroup className={fields}>
        {field("staff_limit", "Staff limit", { min: 0, required: true, placeholder: "e.g. 5" })}
        {field("location_limit", "Location limit", { min: 1, required: true, placeholder: "e.g. 1" })}
      </FieldGroup>
    </WorkspaceFormSection>
    <WorkspaceFormSection title="Pricing & availability">
      <FieldGroup className={fields}>
        {field("price_minor", "Price in minor units", { min: 0, placeholder: "149900" })}
        {field("price_currency", "Price currency", { required: values.price_minor !== "", placeholder: "INR", maxLength: 3 })}
        <Field>
          <FieldLabel htmlFor="billing_period">Billing period</FieldLabel>
          <WorkspaceSelect id="billing_period" placeholder="Choose a billing period" name="billing_period" value={period} required onValueChange={value => {
            if (value === "monthly" || value === "yearly") setPeriod(value)
          }} options={[{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }]} />
        </Field>
        <Field orientation="horizontal" className="self-end rounded-control border bg-muted/35 px-2 py-1">
          <FieldLabel htmlFor="plan-active">Available for assignment</FieldLabel>
          <Switch size="sm" id="plan-active" name="is_active" checked={available} onCheckedChange={setAvailable} />
        </Field>
      </FieldGroup>
    </WorkspaceFormSection>
    <WorkspaceFormSection title="Plan card preview" muted>
      <Card size="sm" className="border py-0 ring-0">
        <CardContent className="flex flex-col gap-2 p-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold wrap-anywhere">{values.name.trim() || "Untitled plan"}</p>
              {values.code.trim() && <p className="font-mono text-xs break-all text-muted-foreground">{values.code.trim().toLowerCase()}</p>}
            </div>
            <p className="text-sm font-semibold text-primary">{price}{period && <span className="text-xs font-normal text-muted-foreground"> / {period}</span>}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="outline">{values.staff_limit || "—"} staff</Badge>
            <Badge variant="outline">{values.location_limit || "—"} {values.location_limit === "1" ? "location" : "locations"}</Badge>
            <Badge variant="status" data-status={available ? "active" : "retired"}>{available ? "Available for assignment" : "Hidden from assignment"}</Badge>
          </div>
        </CardContent>
      </Card>
    </WorkspaceFormSection>
  </form>
}

function Plans() {
  const { plans, pagination } = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const search = Route.useSearch()
  const router = useRouter()
  const [panel, setPanel] = useState<{ mode: "create" } | { mode: "view" | "edit"; plan: PlatformPlan } | null>(null)
  const [busy, setBusy] = useState(false)
  const plan = panel && panel.mode !== "create" ? panel.plan : null
  const viewing = panel?.mode === "view" && plan !== null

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
          className={viewing ? undefined : "workspace-create-sheet"}
          icon={viewing ? undefined : <Tag />}
          footerNote={viewing ? undefined : "Price uses the selected currency’s minor units."}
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
                ["Price", formatPlanRate(plan.price_minor, plan.price_currency)],
              ].map(([label, value]) => (
                <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          ) : (
            <PlanForm key={plan?.id ?? "new"} plan={plan} submit={submit} />
          )}
        </WorkspaceSheet>
      )}
      <div className="mt-4"><WorkspaceSearch label="Search plans" query={search.q} placeholder="Plan name or code"
        onSearch={(q, fields) => void navigate({ search: { q, page: 1, status: String(fields.get("status") ?? "") } })}>
        <Field><FieldLabel htmlFor="plan-status-filter">Status</FieldLabel>
          <WorkspaceSelect key={search.status} id="plan-status-filter" placeholder="All statuses" name="status" defaultValue={search.status}
            options={[{ value: "", label: "All statuses" }, { value: "active", label: "Active" }, { value: "retired", label: "Retired" }]} />
        </Field>
      </WorkspaceSearch></div>
      {plans.length > 0 ? <ul aria-label="Subscription plans" className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {plans.map(item => <li key={item.id} className="min-w-0">
          <Card className="h-full">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-[family-name:var(--hospitality-display)] text-2xl wrap-anywhere">{item.name}</h2>
                <Badge variant="status" data-status={item.is_active ? "active" : "retired"}>{item.is_active ? "Active" : "Retired"}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{item.code}</p>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="font-bold text-primary tabular-nums">{formatPlanRate(item.price_minor, item.price_currency)} <span className="text-sm font-normal text-muted-foreground">{item.billing_period}</span></p>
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
