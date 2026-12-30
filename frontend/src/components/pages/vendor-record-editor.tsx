import { useEffect, useId, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { WorkspaceFormSection } from "@/components/pages/workspace-form-section"
import { WorkspaceSelect } from "@/components/workspace-combobox"
import { LoadingLayout, SkeletonRows } from "@/components/loading-layout"
import { Textarea } from "@/components/ui/textarea"
import { productLabel, recordLabel, staffGrants, type EditorField, type RecordRow } from "@/config/vendor-records"
import { workspaceApi } from "@/lib/api"
import { cn } from "@/lib/utils"

type Reference = { id: string | number; uuid: string; name: string; variant_name?: string | null; is_active?: boolean }

function ReferenceField({ field, row }: { field: EditorField; row?: RecordRow }) {
  const [records, setRecords] = useState<Reference[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [selection, setSelection] = useState<Record<string, boolean>>({})
  const saved = Array.isArray(row?.[field.key]) ? row[field.key] as { id?: string | number; product_id?: string | number; price_minor?: number | null }[] : []
  const existingReference = (record: Reference) =>
    saved.find(item => [record.uuid, String(record.id)].includes(String(item.id ?? item.product_id)))
  const selectedCount = records?.filter(record => selection[record.uuid] ?? Boolean(existingReference(record))).length
  useEffect(() => {
    const abort = new AbortController()
    void workspaceApi.all<Reference>(field.source!, abort.signal).then(
      result => { if (!abort.signal.aborted) setRecords(result) },
      () => { if (!abort.signal.aborted) setFailed(true) },
    )
    return () => abort.abort()
  }, [field.source])
  return <FieldSet className="gap-2">
    <FieldLegend variant="label" className="w-full">
      <span className="flex justify-between gap-2">
        {field.label}
        {selectedCount !== undefined && <span className="text-2xs text-muted-foreground">{selectedCount} selected</span>}
      </span>
    </FieldLegend>
    {failed ? <Alert variant="destructive"><AlertDescription>Could not load {field.label.toLowerCase()}.</AlertDescription></Alert>
      : records === null ? <LoadingLayout label={`Loading ${field.label.toLowerCase()}`}><SkeletonRows count={2} /></LoadingLayout>
        : <>
          <Input type="hidden" name={field.key + "_loaded"} value="1" />
          {records.length ? <div className={cn("grid max-h-40 gap-2 overflow-y-auto rounded-control border bg-card p-2",
            field.key !== "items" && "grid-cols-2")}>
            {records.map(record => {
              const existing = existingReference(record)
              const name = productLabel(record)
              return <Field orientation="horizontal" key={record.uuid}>
                <Checkbox id={field.key + record.uuid} name={field.key} value={JSON.stringify({ id: record.uuid, name })}
                  checked={selection[record.uuid] ?? Boolean(existing)}
                  onCheckedChange={checked => setSelection(current => ({ ...current, [record.uuid]: checked }))} />
                <FieldLabel htmlFor={field.key + record.uuid}>{name}</FieldLabel>
                {field.key === "items" && <Input type="number" min={0} step={1} name={"menu-price-" + record.uuid}
                  aria-label={`Menu price for ${name} in minor units`} className="w-24 shrink-0"
                  defaultValue={existing?.price_minor ?? ""} placeholder="Base price" />}
              </Field>
            })}
          </div> : <p className="rounded-control border border-dashed bg-card px-2 py-1.5 text-xs text-muted-foreground">No records available.</p>}
        </>}
  </FieldSet>
}

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
type Schedule = { days: number[]; start: string; end: string }

function MenuScheduleField({ initial, onChange }: { initial?: Schedule; onChange?: (value: Schedule) => void }) {
  const id = useId()
  const [schedule, setSchedule] = useState<Schedule>(initial ?? { days: [], start: "", end: "" })
  function update(patch: Partial<Schedule>) {
    const next = { ...schedule, ...patch }
    setSchedule(next)
    onChange?.(next)
  }
  return <FieldSet className="gap-2">
    <FieldLegend variant="label">Weekdays and hours</FieldLegend>
    <p className="text-xs text-muted-foreground">Times use the workspace timezone. Leave the schedule empty for all hours.</p>
    <ToggleGroup multiple size="sm" variant="outline" spacing={1} aria-label="Weekdays"
      className="grid w-full grid-cols-7" value={schedule.days.map(String)}
      onValueChange={days => update({ days: days.map(Number).sort((a, b) => a - b) })}>
      {weekdays.map((day, index) => <ToggleGroupItem key={day} value={String(index)} className="min-w-0 px-0">{day}</ToggleGroupItem>)}
    </ToggleGroup>
    {schedule.days.map(day => <input key={day} type="hidden" name="schedule_day" value={day} />)}
    <FieldGroup className="grid grid-cols-2">
      <Field><FieldLabel htmlFor={id + "-start"}>Starts at</FieldLabel>
        <Input id={id + "-start"} name="schedule_start" type="time" value={schedule.start}
          onChange={event => update({ start: event.target.value })} /></Field>
      <Field><FieldLabel htmlFor={id + "-end"}>Ends at</FieldLabel>
        <Input id={id + "-end"} name="schedule_end" type="time" value={schedule.end}
          onChange={event => update({ end: event.target.value })} /></Field>
    </FieldGroup>
  </FieldSet>
}

function EditorInput({ field, row, onChange, disabled, className, unit, hint }: {
  field: EditorField; row?: RecordRow; onChange?: (value: string | boolean | Schedule) => void
  disabled?: boolean; className?: string; unit?: string; hint?: string
}) {
  const id = useId()
  const initial = row?.[field.key] ?? field.initial
  const value = typeof initial === "string" || typeof initial === "number" ? String(initial) : ""
  if (field.type === "references") return <div className={className}><ReferenceField field={field} row={row} /></div>
  if (field.type === "menu-schedule") {
    return <div className={className}><MenuScheduleField initial={initial as Schedule | undefined} onChange={onChange} /></div>
  }
  if (field.type === "checkbox") return <Field orientation="horizontal" className={className}>
    <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
    <Switch size="sm" id={id} name={field.key} disabled={disabled} defaultChecked={initial === true} onCheckedChange={onChange} />
  </Field>
  const fieldLabel = field.label.replace(/\s*\(.+\)$/, "").toLowerCase()
  const placeholder = field.type === "password" ? "At least 8 characters"
    : field.type === "email" ? "name@example.com"
      : field.key === "sku" ? "e.g. COFFEE-250G"
        : field.key === "variant_name" ? "e.g. 500 g"
          : `Enter ${fieldLabel}`
  const inputProps = {
    id, name: field.key, defaultValue: field.type === "password" ? undefined : value,
    placeholder, type: field.type || "text", required: field.required, disabled,
    min: field.type === "number" ? 0 : undefined, max: field.type === "number" ? field.max : undefined,
    minLength: field.type === "password" ? 8 : undefined,
    maxLength: field.type === "number" ? undefined : field.max,
    autoComplete: field.type === "password" ? "new-password" : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange?.(event.target.value),
  }
  return <Field className={className} data-disabled={disabled}>
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
      {hint && <span className="text-2xs font-semibold text-muted-foreground tabular-nums">{hint}</span>}
    </div>
    {field.type === "select"
      ? <WorkspaceSelect id={id} name={field.key} defaultValue={value} required={field.required}
        disabled={disabled} onValueChange={onChange}
        placeholder={`Choose ${field.label.toLowerCase()}`}
        options={(field.choices ?? []).map(choice => ({ value: choice, label: recordLabel(choice) }))} />
      : field.type === "textarea"
        ? <Textarea id={id} name={field.key} defaultValue={value} placeholder={placeholder} maxLength={field.max} required={field.required}
          onChange={event => onChange?.(event.target.value)} />
        : unit ? <InputGroup>
          {field.key === "price_minor" && <InputGroupAddon><InputGroupText>{unit}</InputGroupText></InputGroupAddon>}
          <InputGroupInput {...inputProps} />
          {field.key !== "price_minor" && <InputGroupAddon align="inline-end"><InputGroupText>{unit}</InputGroupText></InputGroupAddon>}
        </InputGroup> : <Input {...inputProps} />}
  </Field>
}

const editorSections = {
  products: [
    { title: "Product details", keys: ["name", "sku", "variant_name", "description", "categories"] },
    { title: "Unit & pricing", keys: ["stock_unit", "units_per_sale", "price_minor"] },
    { title: "Availability & inventory", keys: ["is_available", "is_taxable", "track_inventory", "stock", "low_stock_threshold"] },
  ],
  categories: [
    { title: "Category details", keys: ["name", "description"] },
    { title: "Display & visibility", keys: ["display_order", "is_active"] },
  ],
  menus: [
    { title: "Menu details", keys: ["name", "description", "items"] },
    { title: "Checkout schedule", keys: ["schedule", "is_active"] },
  ],
  pricing: [
    { title: "Rule definition", keys: ["name", "kind", "value_type", "value"] },
    { title: "Application behavior", keys: ["is_active", "is_auto_apply", "is_inclusive", "is_taxable"] },
  ],
  staff: [
    { title: "Staff details", keys: ["name", "user_name", "email"] },
    { title: "Account & access", keys: ["status", "password", "discount_limit_bps", "revenue_visible", "locations"] },
  ],
}

const fullWidthFields = new Set(["name", "description", "price_minor", "display_order", "value", "password", "discount_limit_bps"])
export type StructuredEditorKind = keyof typeof editorSections
type Currency = { code: string; exponent: number }

function catalogMoney(raw: string, currency?: Currency) {
  if (!raw) return "—"
  if (!currency?.code || !Number.isInteger(currency.exponent)) return raw + " minor units"
  return new Intl.NumberFormat(undefined, { style: "currency", currency: currency.code })
    .format(Number(raw) / 10 ** currency.exponent)
}

export function StructuredRecordEditor({ kind, fields, row, currency }: {
  kind: StructuredEditorKind; fields: EditorField[]; row?: RecordRow; currency?: Currency
}) {
  const [draft, setDraft] = useState<RecordRow>({})
  const id = useId()
  const value = (key: string) => draft[key] ?? row?.[key] ?? fields.find(field => field.key === key)?.initial
  const text = (key: string) => String(value(key) ?? "").trim()
  const status = value("is_active") ? "Active" : "Inactive"
  const tracked = value("track_inventory") === true
  const schedule = value("schedule") as Schedule | null | undefined
  const hasSchedule = Boolean(schedule?.days.length || schedule?.start || schedule?.end)
  const price = catalogMoney(text("price_minor"), currency)
  const ruleValue = text("value")
  const calculation = text("value_type")
  const rulePreview = !ruleValue || !calculation ? "—" : calculation === "percent"
    ? `${ruleValue} bps (${new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 }).format(Number(ruleValue) / 10000)})`
    : catalogMoney(ruleValue, currency)
  const untitled = (record: string) => text("name") || `Untitled ${record}`
  const summary = {
    products: [
      ["Product", untitled("product")], ["Price", price],
      ["SKU / Size", [text("sku"), text("variant_name")].filter(Boolean).join(" · ") || "—"],
      ["Per sale", [text("units_per_sale") || "1", recordLabel(text("stock_unit"))].filter(Boolean).join(" ")],
      ["Flags", `${value("is_available") ? "Available" : "Hidden"} · ${value("is_taxable") ? "Taxable" : "Non-taxable"}`],
      ["Inventory", tracked ? `${row ? "Tracked" : `Opening ${text("stock") || "0"}`} · Low at ${text("low_stock_threshold") || "0"}` : "Untracked"],
    ],
    categories: [
      ["Category", untitled("category")], ["Description", text("description") || "Not provided"],
      ["Display order", text("display_order") || "0"], ["Status", status],
    ],
    menus: [
      ["Menu", untitled("menu")], ["Days", schedule?.days.map(day => weekdays[day]).join(", ") || (hasSchedule ? "Choose weekdays" : "Every day")],
      ["Hours", !hasSchedule ? "All hours" : schedule?.start && schedule.end && schedule.start !== schedule.end
        ? `${schedule.start} – ${schedule.end}` : "Choose different start and end times"],
      ["Status", status],
    ],
    pricing: [
      ["Rule", untitled("pricing rule")], ["Type", recordLabel(text("kind")) || "Not set"], ["Value", rulePreview],
      ["Execution", value("is_auto_apply") ? "Auto apply" : "Manual apply"],
      ["Pricing", `${value("is_inclusive") ? "Included in price" : "Added at checkout"}${value("is_taxable") ? " · Taxable" : ""}`],
      ["Status", status],
    ],
    staff: [
      ["Staff member", untitled("staff member")], ["Username", text("user_name") || "—"],
      ["Email", text("email") || "—"], ["Status", recordLabel(text("status"))],
      ["Discount limit", `${Number(text("discount_limit_bps")) / 100}%`],
      ["Revenue access", value("revenue_visible") ? "Allowed" : "Restricted"],
    ],
  }[kind]

  return <>
    {editorSections[kind].map(({ title, keys }, index) => <WorkspaceFormSection key={title} title={title} muted={index % 2 === 1}>
      <FieldGroup className="grid grid-cols-2">
        {keys.map(key => {
          const field = fields.find(item => item.key === key)
          if (!field || (row && (key === "stock" || field.type === "password"))) return null
          const toggle = field.type === "checkbox"
          const fullWidth = fullWidthFields.has(key) || toggle || field.type === "references" || field.type === "menu-schedule"
          const inventoryField = key === "stock" || key === "low_stock_threshold"
          const unit = key === "units_per_sale" ? "units" : key === "price_minor" ? currency?.code
            : key === "discount_limit_bps" ? "bps"
              : key === "value" ? calculation === "percent" ? "bps" : calculation === "fixed" ? currency?.code : undefined : undefined
          return <EditorInput key={key} field={field} row={row} unit={unit}
            hint={key === "price_minor" ? price : key === "value" ? rulePreview : undefined}
            disabled={Boolean(row && field.createOnly) || (inventoryField && !tracked)}
            className={cn("min-w-0", fullWidth && "col-span-2", toggle && "min-h-7 justify-between border-b px-1 py-1")}
            onChange={field.type === "password" ? undefined : next => setDraft(current => ({ ...current, [key]: next }))} />
        })}
      </FieldGroup>
    </WorkspaceFormSection>)}
    {kind === "staff" && <WorkspaceFormSection title="Staff permissions">
      <FieldSet className="gap-0">
        <FieldLegend className="sr-only">Staff permissions</FieldLegend>
        {staffGrants.map(grant => <Field key={grant} orientation="horizontal" className="min-h-7 justify-between border-b px-1">
          <FieldLabel htmlFor={id + grant}>{recordLabel(grant.replace(".", " "))}</FieldLabel>
          <Checkbox id={id + grant} name="permissions" value={"tenant." + grant} defaultChecked={Array.isArray(row?.permissions) &&
            (row.permissions.includes(grant) || row.permissions.includes("tenant." + grant))} />
        </Field>)}
      </FieldSet>
    </WorkspaceFormSection>}
    <WorkspaceFormSection title="Summary" muted>
      <dl className="divide-y rounded-lg border bg-card">
        {summary.map(([label, detail]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 px-2.5 py-1.5">
          <dt className="font-semibold text-muted-foreground">{label}</dt>
          <dd className={cn("text-right font-semibold tabular-nums wrap-anywhere",
            (label === "Price" || label === "Value" || detail === "Active") && "text-primary")}>{detail}</dd>
        </div>)}
      </dl>
    </WorkspaceFormSection>
  </>
}

export function VendorRecordEditor({ fields, row }: { fields: EditorField[]; row?: RecordRow }) {
  return <FieldGroup>
    {fields.filter(field => !(row && field.createOnly)).map(field => <EditorInput key={field.key} field={field} row={row} />)}
  </FieldGroup>
}
