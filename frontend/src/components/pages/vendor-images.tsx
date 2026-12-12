import { useEffect, useId, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api"
import type { VendorImage, VendorImageKind, VendorImageTargets } from "@/lib/platform-types"

const labels: Record<VendorImageKind, string> = {
  logo: "Vendor logo", owner: "Owner photo", background: "Background image", staff: "Staff photo", product: "Product image",
}

function encodeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result.split(",")[1] ?? "") : reject()
    reader.onerror = () => reject()
    reader.readAsDataURL(file)
  })
}

export function VendorImages({ load, upload, sign, targets, onUploaded }: {
  load: () => Promise<{ images: VendorImage[] }>
  upload: (body: Record<string, unknown>) => Promise<VendorImage>
  sign: (uuid: string) => Promise<{ url: string }>
  targets?: VendorImageTargets
  onUploaded?: () => void
}) {
  const id = useId()
  const [kind, setKind] = useState<VendorImageKind>("logo")
  const [entity, setEntity] = useState("")
  const [images, setImages] = useState<VendorImage[] | null>(null)
  const [preview, setPreview] = useState<{ url: string; label: string } | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [version, setVersion] = useState(0)
  const product = targets?.products.find(item => item.uuid === entity)
  useEffect(() => {
    let current = true
    void load().then(
      result => { if (current) setImages(result.images) },
      error => { if (current) setError(error instanceof ApiError ? error.message : "Could not load images.") },
    )
    return () => { current = false }
  }, [load, version])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const file = fields.get("file")
    if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024) {
      setError("Choose a JPEG, PNG, or WebP image of up to 5 MB.")
      return
    }
    setBusy(true)
    setError("")
    try {
      const category = fields.get("category")
      const image = await upload({ kind, request_id: requestId, content: await encodeImage(file),
        ...(entity ? { entity_uuid: entity } : {}), ...(category ? { category_id: category } : {}) })
      setImages(current => [image, ...(current ?? []).filter(item => item.uuid !== image.uuid)])
      setRequestId(crypto.randomUUID())
      const input = form.elements.namedItem("file")
      if (input instanceof HTMLInputElement) input.value = ""
      onUploaded?.()
    } catch (error) {
      setError(error instanceof ApiError ? error.message : "Could not upload the image.")
    } finally { setBusy(false) }
  }

  async function openImage(image: VendorImage) {
    setError("")
    try { setPreview({ ...await sign(image.uuid), label: labels[image.kind] }) }
    catch (error) { setError(error instanceof ApiError ? error.message : "Could not open the image.") }
  }

  return <div className="flex flex-col gap-4">
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <form onSubmit={submit}>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel htmlFor={id + "-kind"}>Image type</FieldLabel>
          <NativeSelect id={id + "-kind"} className="w-full" value={kind} disabled={busy} onChange={event => {
            setKind(event.target.value as VendorImageKind)
            setEntity("")
          }}>
            {(Object.keys(labels) as VendorImageKind[]).filter(type => targets || (type !== "staff" && type !== "product"))
              .map(type => <NativeSelectOption value={type} key={type}>{labels[type]}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        {(kind === "product" || kind === "staff") && <Field>
          <FieldLabel htmlFor={id + "-entity"}>{kind === "product" ? "Product" : "Staff member"}</FieldLabel>
          <NativeSelect id={id + "-entity"} className="w-full" value={entity} disabled={busy} required onChange={event => setEntity(event.target.value)}>
            <NativeSelectOption value="">Choose {kind === "staff" ? "a staff member" : "a product"}</NativeSelectOption>
            {kind === "staff" ? targets?.staff.map(item => <NativeSelectOption key={item.uuid} value={item.uuid}>{item.name ?? item.user_name}</NativeSelectOption>)
              : targets?.products.map(item => <NativeSelectOption key={item.uuid} value={item.uuid}>{item.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>}
        {!!product?.categories.length && <Field>
          <FieldLabel htmlFor={id + "-category"}>Product category</FieldLabel>
          <NativeSelect key={entity} id={id + "-category"} name="category" className="w-full" disabled={busy}>
            {product.categories.map(category => <NativeSelectOption key={category.id} value={String(category.id)}>{category.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>}
        <Field>
          <FieldLabel htmlFor={id + "-file"}>Image file</FieldLabel>
          <Input id={id + "-file"} type="file" name="file" accept="image/png,image/jpeg,image/webp" disabled={busy} required />
        </Field>
        <Button className="self-start" type="submit" disabled={busy}>{busy ? "Uploading…" : "Upload image"}</Button>
      </FieldGroup>
    </form>
    {preview && <img src={preview.url} alt={preview.label} className="max-h-56 max-w-full self-start rounded-md object-contain" />}
    {images?.length ? <ul className="space-y-1">
      {images.map(image => <li key={image.uuid}>
        <Button variant="link" onClick={() => void openImage(image)}>{labels[image.kind]} · {image.uuid.slice(0, 8)}</Button>
      </li>)}
    </ul> : images ? null : error ? (
      <Button className="self-start" variant="outline" onClick={() => { setError(""); setVersion(value => value + 1) }}>Retry loading images</Button>
    ) : <Skeleton className="h-10" />}
  </div>
}
