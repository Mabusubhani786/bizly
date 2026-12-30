import { useEffect, useId, useState } from "react"
import { ImageIcon } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { businessTypeOptions, type VendorProfile } from "@/lib/platform-types"

export function VendorProfileFields({ profile }: { profile?: VendorProfile }) {
  return <>
    <VendorBusinessFields profile={profile} />
    <VendorLogoFields profile={profile} />
  </>
}

export function VendorBusinessFields({ profile }: { profile?: VendorProfile | undefined }) {
  const id = useId()
  const [type, setType] = useState(profile?.business_type ?? "")
  return <>
    <Field>
      <FieldLabel htmlFor={id + "-type"}>Business type</FieldLabel>
      <WorkspaceCombobox id={id + "-type"} name="business_type" value={type} onValueChange={setType}
        placeholder="Choose a business type" options={businessTypeOptions} />
    </Field>
    {type === "other" && <Field>
      <FieldLabel htmlFor={id + "-custom-type"}>Custom business type</FieldLabel>
      <Input id={id + "-custom-type"} placeholder="e.g. Specialty coffee roaster" name="business_type_label" defaultValue={profile?.business_type_label ?? ""} maxLength={100} required />
    </Field>}
    <Field className="sm:col-span-2">
      <FieldLabel htmlFor={id + "-description"}>Business description</FieldLabel>
      <Textarea id={id + "-description"} placeholder="Describe what the business offers" name="business_description" defaultValue={profile?.business_description ?? ""} maxLength={500} />
    </Field>
  </>
}

export function VendorLogoFields({ profile, preview = false }: { profile?: VendorProfile | undefined; preview?: boolean }) {
  const id = useId()
  const [logoSource, setLogoSource] = useState("url")
  const [url, setUrl] = useState(profile?.logo_url ?? "")
  const [fileUrl, setFileUrl] = useState("")
  useEffect(() => () => {
    if (fileUrl) URL.revokeObjectURL(fileUrl)
  }, [fileUrl])
  const source = logoSource === "upload" ? fileUrl : url.trim()
  const previewUrl = (source.startsWith("blob:") || /^https?:\/\//i.test(source) && URL.canParse(source)) ? source : ""
  return <Tabs className="sm:col-span-2" value={logoSource} onValueChange={setLogoSource}>
      <TabsList aria-label="Vendor logo source">
        <TabsTrigger value="url">Logo URL</TabsTrigger>
        <TabsTrigger value="upload">Upload image</TabsTrigger>
      </TabsList>
      <div className={preview ? "grid items-start gap-2 min-[420px]:grid-cols-[116px_minmax(0,1fr)]" : undefined}>
        {preview && <Avatar className="vendor-logo-stage h-[78px] w-[116px] rounded-control border after:hidden">
          <AvatarImage src={previewUrl || undefined} alt="Vendor logo preview" referrerPolicy="no-referrer" className="rounded-none object-contain p-1" />
          <AvatarFallback className="rounded-control"><ImageIcon className="size-5" aria-hidden /></AvatarFallback>
        </Avatar>}
        <TabsContent value="url" keepMounted>
          <Field>
            <FieldLabel htmlFor={id + "-logo"}>Vendor logo URL</FieldLabel>
            <Input id={id + "-logo"} placeholder="https://example.com/logo.png" name="logo_url" type="url" value={url} onChange={event => setUrl(event.target.value)}
              maxLength={2048} disabled={logoSource !== "url"} />
          </Field>
        </TabsContent>
        <TabsContent value="upload" keepMounted>
          <Field>
            <FieldLabel htmlFor={id + "-logo-file"}>Vendor logo image</FieldLabel>
            <Input id={id + "-logo-file"} name="logo_file" type="file" accept="image/jpeg,image/png,image/webp"
              onChange={event => {
                const file = event.target.files?.[0]
                if (preview) setFileUrl(file ? URL.createObjectURL(file) : "")
              }}
              required={logoSource === "upload"} disabled={logoSource !== "upload"} />
          </Field>
        </TabsContent>
      </div>
    </Tabs>
}
