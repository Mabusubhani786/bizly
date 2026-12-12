import { useId, useState } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { businessTypeLabel, businessTypes, type VendorProfile } from "@/lib/platform-types"

export function BusinessTypeOptions() {
  return businessTypes.map(type => <NativeSelectOption key={type} value={type}>{businessTypeLabel(type)}</NativeSelectOption>)
}

export function VendorProfileFields({ profile }: { profile?: VendorProfile }) {
  const id = useId()
  const [type, setType] = useState(profile?.business_type ?? "")
  return <>
    <Field>
      <FieldLabel htmlFor={id + "-type"}>Business type</FieldLabel>
      <NativeSelect id={id + "-type"} name="business_type" className="w-full" value={type} onChange={event => setType(event.target.value)}>
        <NativeSelectOption value="">Choose a business type</NativeSelectOption>
        <BusinessTypeOptions />
      </NativeSelect>
    </Field>
    {type === "other" && <Field>
      <FieldLabel htmlFor={id + "-custom-type"}>Custom business type</FieldLabel>
      <Input id={id + "-custom-type"} name="business_type_label" defaultValue={profile?.business_type_label ?? ""} maxLength={100} required />
    </Field>}
    <Field className="sm:col-span-2">
      <FieldLabel htmlFor={id + "-description"}>Business description</FieldLabel>
      <Textarea id={id + "-description"} name="business_description" defaultValue={profile?.business_description ?? ""} maxLength={500} />
    </Field>
    <Field className="sm:col-span-2">
      <FieldLabel htmlFor={id + "-logo"}>Vendor logo URL</FieldLabel>
      <Input id={id + "-logo"} name="logo_url" type="url" defaultValue={profile?.logo_url ?? ""} maxLength={2048} />
    </Field>
  </>
}
