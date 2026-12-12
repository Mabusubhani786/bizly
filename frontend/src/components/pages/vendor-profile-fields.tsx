import { useId, useState } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { businessTypeLabel, businessTypes, type VendorProfile } from "@/lib/platform-types"

export function BusinessTypeOptions() {
  return businessTypes.map(type => <NativeSelectOption key={type} value={type}>{businessTypeLabel(type)}</NativeSelectOption>)
}

export function VendorProfileFields({ profile }: { profile?: VendorProfile }) {
  const id = useId()
  const [type, setType] = useState(profile?.business_type ?? "")
  const [logoSource, setLogoSource] = useState("url")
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
    <Tabs className="sm:col-span-2" value={logoSource} onValueChange={setLogoSource}>
      <TabsList aria-label="Vendor logo source">
        <TabsTrigger value="url">Logo URL</TabsTrigger>
        <TabsTrigger value="upload">Upload image</TabsTrigger>
      </TabsList>
      <TabsContent value="url" keepMounted>
        <Field>
          <FieldLabel htmlFor={id + "-logo"}>Vendor logo URL</FieldLabel>
          <Input id={id + "-logo"} name="logo_url" type="url" defaultValue={profile?.logo_url ?? ""}
            maxLength={2048} disabled={logoSource !== "url"} />
        </Field>
      </TabsContent>
      <TabsContent value="upload" keepMounted>
        <Field>
          <FieldLabel htmlFor={id + "-logo-file"}>Vendor logo image</FieldLabel>
          <Input id={id + "-logo-file"} name="logo_file" type="file" accept="image/jpeg,image/png,image/webp"
            required={logoSource === "upload"} disabled={logoSource !== "upload"} />
        </Field>
      </TabsContent>
    </Tabs>
  </>
}
