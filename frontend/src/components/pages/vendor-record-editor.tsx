import { useEffect, useId, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { productLabel, recordLabel, staffGrants, type EditorField, type RecordRow } from "@/config/vendor-records"
import { workspaceApi } from "@/lib/api"

type Reference = { id: string | number; uuid: string; name: string; variant_name?: string | null; is_active?: boolean }

function ReferenceField({ field, row }: { field: EditorField; row?: RecordRow }) {
  const [records, setRecords] = useState<Reference[] | null>(null)
  const [failed, setFailed] = useState(false)
  const saved = Array.isArray(row?.[field.key]) ? row[field.key] as { id?: string | number; product_id?: string | number; price_minor?: number | null }[] : []
  useEffect(() => {
    const abort = new AbortController()
    void workspaceApi.all<Reference>(field.source!, abort.signal).then(
      result => { if (!abort.signal.aborted) setRecords(result) },
      () => { if (!abort.signal.aborted) setFailed(true) },
    )
    return () => abort.abort()
  }, [field.source])
  return <fieldset className="space-y-2">
    <legend className="text-sm font-medium">{field.label}</legend>
    {failed ? <Alert variant="destructive"><AlertDescription>Could not load {field.label.toLowerCase()}.</AlertDescription></Alert>
      : records === null ? <Skeleton className="h-8" />
        : <>
          <input type="hidden" name={field.key + "_loaded"} value="1" />
          {records.length ? <div className="grid max-h-40 gap-2 overflow-y-auto sm:grid-cols-2">
            {records.map(record => {
              const existing = saved.find(item => [record.uuid, String(record.id)].includes(String(item.id ?? item.product_id)))
              const name = productLabel(record)
              return <Field orientation="horizontal" key={record.uuid}>
                <Checkbox id={field.key + record.uuid} name={field.key} value={JSON.stringify({ id: record.uuid, name })}
                  defaultChecked={!!existing} />
                <FieldLabel htmlFor={field.key + record.uuid}>{name}</FieldLabel>
                {field.key === "items" && <Input type="number" min={0} step={1} name={"menu-price-" + record.uuid}
                  aria-label={`Menu price for ${name} in minor units`} className="w-28"
                  defaultValue={existing?.price_minor ?? ""} placeholder="Base price" />}
              </Field>
            })}
          </div> : <p className="text-sm text-muted-foreground">No records available.</p>}
        </>}
  </fieldset>
}

function EditorInput({ field, row }: { field: EditorField; row?: RecordRow }) {
  const id = useId()
  const initial = row?.[field.key] ?? field.initial
  const value = typeof initial === "string" || typeof initial === "number" ? String(initial) : ""
  if (field.type === "references") return <ReferenceField field={field} row={row} />
  if (field.type === "menu-schedule") {
    const schedule = initial as { days: number[]; start: string; end: string } | undefined
    return <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{field.label}</legend>
      <p className="text-sm text-muted-foreground">Times use the workspace timezone. Leave the schedule empty for all hours.</p>
      <div className="flex flex-wrap gap-3">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) => <Field key={day} orientation="horizontal">
          <Checkbox id={id + day} name="schedule_day" value={String(index)} defaultChecked={schedule?.days.includes(index)} />
          <FieldLabel htmlFor={id + day}>{day}</FieldLabel>
        </Field>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field><FieldLabel htmlFor={id + "-start"}>Starts at</FieldLabel>
          <Input id={id + "-start"} name="schedule_start" type="time" defaultValue={schedule?.start} /></Field>
        <Field><FieldLabel htmlFor={id + "-end"}>Ends at</FieldLabel>
          <Input id={id + "-end"} name="schedule_end" type="time" defaultValue={schedule?.end} /></Field>
      </div>
    </fieldset>
  }
  if (field.type === "checkbox") return <Field orientation="horizontal">
    <Switch size="sm" id={id} name={field.key} defaultChecked={initial === true} />
    <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
  </Field>
  return <Field>
    <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
    {field.type === "select"
      ? <WorkspaceCombobox id={id} name={field.key} defaultValue={value} required={field.required}
        placeholder={`Choose ${field.label.toLowerCase()}`}
        options={(field.choices ?? []).map(choice => ({ value: choice, label: recordLabel(choice) }))} />
      : field.type === "textarea"
        ? <Textarea id={id} name={field.key} defaultValue={value} maxLength={field.max} required={field.required} />
        : <Input id={id} name={field.key} defaultValue={field.type === "password" ? undefined : value}
          type={field.type || "text"} required={field.required} min={field.type === "number" ? 0 : undefined}
          max={field.type === "number" ? field.max : undefined} minLength={field.type === "password" ? 8 : undefined}
          maxLength={field.type === "number" ? undefined : field.max}
          autoComplete={field.type === "password" ? "new-password" : undefined} />}
  </Field>
}

export function VendorRecordEditor({ fields, row, staff }: { fields: EditorField[]; row?: RecordRow; staff: boolean }) {
  const id = useId()
  return <FieldGroup>
    {fields.filter(field => !(row && field.createOnly)).map(field => <EditorInput key={field.key} field={field} row={row} />)}
    {staff && <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Staff permissions</legend>
      {staffGrants.map(grant => <Field key={grant} orientation="horizontal">
        <Checkbox id={id + grant} name="permissions" value={"tenant." + grant} defaultChecked={Array.isArray(row?.permissions) &&
          (row.permissions.includes(grant) || row.permissions.includes("tenant." + grant))} />
        <FieldLabel htmlFor={id + grant}>{recordLabel(grant.replace(".", " "))}</FieldLabel>
      </Field>)}
    </fieldset>}
  </FieldGroup>
}
