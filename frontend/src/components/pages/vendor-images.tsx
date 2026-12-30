import { toast } from "@/components/ui/toast"
import { useEffect, useId, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { WorkspaceCombobox, WorkspaceSelect } from "@/components/workspace-combobox"
import { LoadingLayout, SkeletonRows } from "@/components/loading-layout"
import { ApiError, type PageInfo } from "@/lib/api"
import { WorkspacePagination } from "@/components/workspace-pagination"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import type { VendorImage, VendorImageKind, VendorImageTargets } from "@/lib/platform-types"
import { encodeImage } from "@/lib/vendor-media"

const labels: Record<VendorImageKind, string> = {
  logo: "Vendor logo", owner: "Owner photo", background: "Background image", staff: "Staff photo", product: "Product image",
}

export function VendorImages({ load, upload, sign, targets, onUploaded }: {
  load: (page: number) => Promise<{ images: VendorImage[]; pagination: PageInfo }>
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
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PageInfo>()
  const product = targets?.products.find(item => item.uuid === entity)
  useEffect(() => {
    let current = true
    void load(page).then(
      result => { if (current) { setImages(result.images); setPagination(result.pagination) } },
      error => { if (current) setError(error instanceof ApiError ? error.message : "Could not load images.") },
    )
    return () => { current = false }
  }, [load, page, version])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const file = fields.get("file")
    if (!(file instanceof File)) {
      setError("Choose a JPEG, PNG, or WebP image of up to 5 MB.")
      return
    }
    setBusy(true)
    setError("")
    try {
      const category = fields.get("category")
      await upload({ kind, request_id: requestId, content: await encodeImage(file),
        ...(entity ? { entity_uuid: entity } : {}), ...(category ? { category_id: category } : {}) })
      setPage(1)
      setVersion(current => current + 1)
      setRequestId(crypto.randomUUID())
      const input = form.elements.namedItem("file")
      if (input instanceof HTMLInputElement) input.value = ""
      toast.add({ title: "Image uploaded.", type: "success" })
      onUploaded?.()
    } catch (error) {
      toast.add({ title: error instanceof ApiError ? error.message : "Could not upload the image.", type: "error" })
    } finally { setBusy(false) }
  }

  async function openImage(image: VendorImage) {
    setError("")
    try { setPreview({ ...await sign(image.uuid), label: labels[image.kind] }) }
    catch (error) { toast.add({ title: error instanceof ApiError ? error.message : "Could not open the image.", type: "error" }) }
  }

  return <div className="flex flex-col gap-4">
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <form onSubmit={submit}>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel htmlFor={id + "-kind"}>Image type</FieldLabel>
          <WorkspaceSelect id={id + "-kind"} placeholder="Choose an image type" value={kind} disabled={busy} onValueChange={value => {
            if (!value) return
            setKind(value as VendorImageKind)
            setEntity("")
          }} options={(Object.keys(labels) as VendorImageKind[]).filter(type => targets || (type !== "staff" && type !== "product"))
            .map(type => ({ value: type, label: labels[type] }))} />
        </Field>
        {(kind === "product" || kind === "staff") && <Field>
          <FieldLabel htmlFor={id + "-entity"}>{kind === "product" ? "Product" : "Staff member"}</FieldLabel>
          <WorkspaceCombobox id={id + "-entity"} value={entity} disabled={busy} required onValueChange={setEntity}
            placeholder={kind === "staff" ? "Choose a staff member" : "Choose a product"}
            options={kind === "staff"
              ? (targets?.staff ?? []).map(item => ({ value: item.uuid, label: item.name ?? item.user_name }))
              : (targets?.products ?? []).map(item => ({ value: item.uuid, label: item.name }))} />
        </Field>}
        {!!product?.categories.length && <Field>
          <FieldLabel htmlFor={id + "-category"}>Product category</FieldLabel>
          <WorkspaceCombobox key={entity} id={id + "-category"} placeholder="Choose a product category" name="category" disabled={busy} defaultValue={String(product.categories[0]?.id)}
            options={product.categories.map(category => ({ value: String(category.id), label: category.name }))} />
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
    </ul> : images ? <Empty><EmptyHeader><EmptyDescription>No images on this page.</EmptyDescription></EmptyHeader></Empty> : error ? (
      <Button className="self-start" variant="outline" onClick={() => { setError(""); setVersion(value => value + 1) }}>Retry loading images</Button>
    ) : <LoadingLayout label="Loading images"><SkeletonRows count={2} /></LoadingLayout>}
    <WorkspacePagination pagination={pagination} pageParameter="imagePage" onPageChange={setPage} />
  </div>
}
