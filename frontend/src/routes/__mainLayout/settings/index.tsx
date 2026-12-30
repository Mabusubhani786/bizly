import { toast } from "@/components/ui/toast"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"
import { WorkspaceSheet, WorkspaceSheetRoot } from "@/components/workspace-sheet"
import { WorkspacePagination } from "@/components/workspace-pagination"
import { VendorImages } from "@/components/pages/vendor-images"
import { VendorProfileFields } from "@/components/pages/vendor-profile-fields"
import { WorkspaceCardsSkeleton } from "@/components/pages/platform-page-state"
import { SheetTrigger } from "@/components/ui/sheet"
import { LoadingLayout, SkeletonFields, SkeletonRows } from "@/components/loading-layout"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  ApiError, getHeldVendorUploads, readVendorImages, readVendorImageTargets, readVendorImageUrl, readVendorProfile,
  workspaceApi, requestVendorDeletion, retryVendorUpload, updateVendorProfile, uploadVendorImage,
} from "@/lib/api"
import type { VendorImageTargets, VendorProfile } from "@/lib/platform-types"
import { vendorProfilePayload } from "@/lib/vendor-media"
import { readSession } from "@/lib/session"

export const Route = createFileRoute("/__mainLayout/settings/")({
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <WorkspaceCardsSkeleton label="Loading settings" />,
  component: Settings,
})

function Settings() {
  const owner = readSession()?.user_data.role_code === "VENDOR_OWNER"
  const [panel, setPanel] = useState<"profile" | "images" | "uploads" | "deletion" | "setup" | null>(null)
  const [profile, setProfile] = useState<VendorProfile | null>(null)
  const [templates, setTemplates] = useState<{ code: string; version: number; defaults: { label: string; categories: string[] } }[]>([])
  const [targets, setTargets] = useState<VendorImageTargets>()
  const [uploads, setUploads] = useState<Awaited<ReturnType<typeof getHeldVendorUploads>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function run(work: () => Promise<void>, keepError = false) {
    setBusy(true)
    setError("")
    try { await work() }
    catch (error) {
      const title = error instanceof ApiError ? error.message : "The request could not be completed."
      if (keepError) setError(title)
      else toast.add({ title, type: "error" })
    }
    finally { setBusy(false) }
  }

  function loadUploads(page = 1) {
    return run(async () => setUploads(await getHeldVendorUploads(page)), true)
  }

  function loadProfile() {
    return run(async () => setProfile(await readVendorProfile()), true)
  }

  function loadImageTargets() {
    return run(async () => setTargets(await readVendorImageTargets()), true)
  }

  function submitProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void run(async () => {
      setProfile(await updateVendorProfile(await vendorProfilePayload(form)))
      toast.add({ title: "Business profile saved.", type: "success" })
    })
  }

  function submitDeletion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "")
    void run(async () => {
      await requestVendorDeletion(reason)
      setPanel(null)
      toast.add({ title: "Deletion request submitted for platform review.", type: "success" })
    })
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {owner && (
        <WorkspaceSheetRoot open={panel !== null} busy={busy} onClose={() => setPanel(null)}>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle><h2>Workspace setup</h2></CardTitle></CardHeader>
            <CardContent>
              <SheetTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("setup")
                void run(async () => setTemplates(await workspaceApi.all<typeof templates[number]>("/vendor/templates")))
              }}>Review setup</SheetTrigger>
            </CardContent>
          </Card>
          <Card className="h-full">
            <CardHeader><CardTitle><h2>Business profile</h2></CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <SheetTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("profile")
                setProfile(null)
                void loadProfile()
              }}>Edit business profile</SheetTrigger>
            </CardContent>
          </Card>
          <Card className="h-full">
            <CardHeader><CardTitle><h2>Vendor images</h2></CardTitle></CardHeader>
            <CardContent>
              <SheetTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("images")
                setTargets(undefined)
                void loadImageTargets()
              }}>Manage images</SheetTrigger>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle><h2>Uploads awaiting account review</h2></CardTitle></CardHeader>
            <CardContent>
              <SheetTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("uploads")
                setUploads(null)
                void loadUploads()
              }}>Check held uploads</SheetTrigger>
            </CardContent>
          </Card>
          <Card className="border-destructive/30 lg:col-span-2">
            <CardHeader><CardTitle><h2>Request account deletion</h2></CardTitle></CardHeader>
            <CardContent>
              <SheetTrigger render={<Button variant="destructive" disabled={busy} />} onClick={() => {
                setError("")
                setPanel("deletion")
              }}>Request account deletion</SheetTrigger>
            </CardContent>
          </Card>
          {panel && (
            <WorkspaceSheet
              title={{ profile: "Business profile", images: "Vendor images", uploads: "Held uploads", deletion: "Request account deletion",
                setup: "Workspace setup" }[panel]}
              description={{
                profile: "Update your business description, type, and logo.",
                images: "Upload or preview images for this vendor.",
                uploads: "Review uploads that need owner action.",
                deletion: "Submit a reason for the platform administrator to review.",
                setup: "Review the profile and default location. Add starter categories if needed.",
              }[panel]}
              busy={busy}
              closeLabel={panel === "setup" ? "Close" : undefined}
              actions={panel === "deletion" ? <Button type="submit" form="vendor-deletion-form" disabled={busy}>Submit request</Button>
                : panel === "profile" && profile ? <Button type="submit" form="vendor-profile-form" disabled={busy}>Update</Button>
                : panel === "setup" ? <>
                  {!!templates.length && <Button type="submit" form="vendor-starter-form" variant="outline" disabled={busy}>Add starter categories</Button>}
                  <Button disabled={busy} onClick={() => void run(async () => {
                    await workspaceApi.action("/vendor/setup/complete", "POST")
                    toast.add({ title: "Workspace is ready for orders.", type: "success" })
                  })}>Complete setup</Button>
                </> : undefined}
            >
              <div className="flex flex-col gap-3">
                {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
                {panel === "setup" ? <>
                  <Link to="/workspace/$section" params={{ section: "locations" }} className="underline">Review locations</Link>
                  {!!templates.length && <form id="vendor-starter-form" onSubmit={event => {
                    event.preventDefault()
                    const code = String(new FormData(event.currentTarget).get("template") ?? "")
                    void run(async () => {
                      const applied = await workspaceApi.action("/vendor/templates/" + encodeURIComponent(code) + "/apply", "POST")
                      toast.add({ title: `${applied.categories_added} starter categories added.`, type: "success" })
                    })
                  }}>
                    <Field><FieldLabel htmlFor="vendor-template">Starter template</FieldLabel>
                      <WorkspaceCombobox id="vendor-template" placeholder="Choose a starter template" name="template" required defaultValue={templates[0]?.code}
                        options={templates.map(template => ({ value: template.code, label: template.defaults.label }))} /></Field>
                  </form>}
                </> : panel === "profile" ? profile ? (
                  <form id="vendor-profile-form" onSubmit={submitProfile}>
                    <FieldGroup>
                      <VendorProfileFields key={profile.logo_url ?? ""} profile={profile} />
                    </FieldGroup>
                  </form>
                ) : error ? (
                  <Button className="self-start" variant="outline" onClick={() => void loadProfile()}>Retry</Button>
                ) : <LoadingLayout label="Loading business profile"><SkeletonFields count={3} /></LoadingLayout>
                : panel === "images" ? targets ? (
                  <VendorImages load={readVendorImages} upload={uploadVendorImage} sign={readVendorImageUrl} targets={targets} />
                ) : error ? (
                  <Button className="self-start" variant="outline" onClick={() => void loadImageTargets()}>Retry</Button>
                ) : <LoadingLayout label="Loading vendor images"><SkeletonFields count={2} /></LoadingLayout>
                : panel === "deletion" ? (
                  <form id="vendor-deletion-form" onSubmit={submitDeletion}>
                    <FieldGroup>
                      <Field>
                        <FieldLabel htmlFor="deletion-reason">Reason</FieldLabel>
                        <Input id="deletion-reason" placeholder="Describe why you’re deleting this workspace" name="reason" required maxLength={500} />
                      </Field>
                    </FieldGroup>
                  </form>
                ) : uploads?.receipts.length ? (
                  <ul className="divide-y">
                    {uploads.receipts.map(upload => (
                      <li key={upload.uuid} className="py-2">
                        <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
                          event.preventDefault()
                          const note = String(new FormData(event.currentTarget).get("note") ?? "").trim()
                          void run(async () => {
                          await retryVendorUpload(upload.uuid, note)
                          setUploads(await getHeldVendorUploads(uploads.pagination.current_page))
                          toast.add({ title: "Upload reviewed and applied.", type: "success" })
                          })
                        }}>
                          <Field className="min-w-0 flex-1">
                            <FieldLabel htmlFor={"review-" + upload.uuid}>{upload.reference} · {upload.kind}</FieldLabel>
                            <Input id={"review-" + upload.uuid} name="note" placeholder="Review reason" required maxLength={500} />
                          </Field>
                          <Button variant="outline" disabled={busy} type="submit">Retry upload</Button>
                        </form>
                      </li>
                    ))}
                  </ul>
                ) : uploads ? (
                  <Empty><EmptyHeader><EmptyDescription>No account-related uploads to review.</EmptyDescription></EmptyHeader></Empty>
                ) : error ? (
                  <Button className="self-start" variant="outline" onClick={() => void loadUploads()}>Retry</Button>
                ) : (
                  <LoadingLayout label="Loading held uploads"><SkeletonRows count={2} /></LoadingLayout>
                )}
                {panel === "uploads" && <WorkspacePagination pagination={uploads?.pagination} pageParameter="uploadPage" onPageChange={loadUploads} />}
              </div>
            </WorkspaceSheet>
          )}
        </WorkspaceSheetRoot>
      )}
    </div>
  )
}
