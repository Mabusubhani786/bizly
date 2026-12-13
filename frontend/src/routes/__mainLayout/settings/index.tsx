import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"
import { WorkspaceDrawer } from "@/components/pages/workspace-drawer"
import { VendorImages } from "@/components/pages/vendor-images"
import { VendorProfileFields } from "@/components/pages/vendor-profile-fields"
import { Drawer, DrawerTrigger } from "@/components/ui/drawer"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  ApiError, getHeldVendorUploads, readVendorImages, readVendorImageTargets, readVendorImageUrl, readVendorProfile,
  listWorkspaceRecords, requestVendorDeletion, retryVendorUpload, saveWorkspaceRecord, updateVendorProfile, uploadVendorImage,
} from "@/lib/api"
import type { VendorImageTargets, VendorProfile } from "@/lib/platform-types"
import { vendorProfilePayload } from "@/lib/vendor-media"
import { readSession } from "@/lib/session"

export const Route = createFileRoute("/__mainLayout/settings/")({
  component: Settings,
})

function Settings() {
  const owner = readSession()?.user_data.role_code === "VENDOR_OWNER"
  const [panel, setPanel] = useState<"profile" | "images" | "uploads" | "deletion" | "setup" | null>(null)
  const [profile, setProfile] = useState<VendorProfile | null>(null)
  const [templates, setTemplates] = useState<{ code: string; version: number; defaults: { label: string; categories: string[] } }[]>([])
  const [targets, setTargets] = useState<VendorImageTargets>()
  const [uploads, setUploads] = useState<Awaited<ReturnType<typeof getHeldVendorUploads>>["receipts"] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError("")
    setMessage("")
    try { await work() }
    catch (error) { setError(error instanceof ApiError ? error.message : "The request could not be completed.") }
    finally { setBusy(false) }
  }

  function loadUploads() {
    return run(async () => setUploads((await getHeldVendorUploads()).receipts))
  }

  function loadProfile() {
    return run(async () => setProfile(await readVendorProfile()))
  }

  function loadImageTargets() {
    return run(async () => setTargets(await readVendorImageTargets()))
  }

  function submitProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void run(async () => {
      setProfile(await updateVendorProfile(await vendorProfilePayload(form)))
      setMessage("Business profile saved.")
    })
  }

  function submitDeletion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "")
    void run(async () => {
      await requestVendorDeletion(reason)
      setPanel(null)
      setMessage("Deletion request submitted for platform review.")
    })
  }

  return (
    <div className="flex flex-col items-start gap-5">
      <h1 className="text-2xl font-bold">Settings</h1>
      <Button variant="link" className="h-auto p-0" render={<Link to="/settings/color-palette" />} nativeButton={false}>
        Color palette
      </Button>
      {owner && (
        <Drawer swipeDirection="right" open={panel !== null} onOpenChange={open => {
          if (!open && !busy) setPanel(null)
        }}>
          {!panel && message && <p role="status">{message}</p>}
          <Card className="w-full max-w-xl">
            <CardHeader><CardTitle><h2>Workspace setup</h2></CardTitle></CardHeader>
            <CardContent>
              <DrawerTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("setup")
                void run(async () => setTemplates((await listWorkspaceRecords<typeof templates[number]>("/vendor/templates")).data))
              }}>Review setup</DrawerTrigger>
            </CardContent>
          </Card>
          <Card className="w-full max-w-xl">
            <CardHeader><CardTitle><h2>Business profile</h2></CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <DrawerTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("profile")
                setProfile(null)
                void loadProfile()
              }}>Edit business profile</DrawerTrigger>
              <DrawerTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("images")
                setTargets(undefined)
                void loadImageTargets()
              }}>Manage images</DrawerTrigger>
            </CardContent>
          </Card>
          <Card className="w-full max-w-xl">
            <CardHeader><CardTitle><h2>Uploads awaiting account review</h2></CardTitle></CardHeader>
            <CardContent>
              <DrawerTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setPanel("uploads")
                setUploads(null)
                void loadUploads()
              }}>Check held uploads</DrawerTrigger>
            </CardContent>
          </Card>
          <Card className="w-full max-w-xl">
            <CardHeader><CardTitle><h2>Request account deletion</h2></CardTitle></CardHeader>
            <CardContent>
              <DrawerTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => {
                setError("")
                setMessage("")
                setPanel("deletion")
              }}>Request account deletion</DrawerTrigger>
            </CardContent>
          </Card>
          {panel && (
            <WorkspaceDrawer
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
              closeLabel={panel === "deletion" ? "Cancel" : "Close"}
              actions={panel === "deletion" && <Button type="submit" form="vendor-deletion-form" disabled={busy}>Submit request</Button>}
            >
              <div className="flex flex-col gap-3">
                {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
                {message && <p role="status">{message}</p>}
                {panel === "setup" ? <>
                  <Link to="/workspace/$section" params={{ section: "locations" }} className="underline">Review locations</Link>
                  {!!templates.length && <form className="space-y-3" onSubmit={event => {
                    event.preventDefault()
                    const code = String(new FormData(event.currentTarget).get("template") ?? "")
                    void run(async () => {
                      const applied = await saveWorkspaceRecord("/vendor/templates/" + encodeURIComponent(code) + "/apply", "POST")
                      setMessage(String(applied.categories_added) + " starter categories added.")
                    })
                  }}>
                    <Field><FieldLabel htmlFor="vendor-template">Starter template</FieldLabel>
                      <NativeSelect id="vendor-template" name="template" className="w-full" required>
                        {templates.map(template => <NativeSelectOption key={template.code} value={template.code}>
                          {template.defaults.label}
                        </NativeSelectOption>)}
                      </NativeSelect></Field>
                    <Button type="submit" variant="outline" disabled={busy}>Add starter categories</Button>
                  </form>}
                  <Button disabled={busy} onClick={() => void run(async () => {
                    await saveWorkspaceRecord("/vendor/setup/complete", "POST")
                    setMessage("Workspace is ready for orders.")
                  })}>Complete setup</Button>
                </> : panel === "profile" ? profile ? (
                  <form id="vendor-profile-form" onSubmit={submitProfile}>
                    <FieldGroup>
                      <VendorProfileFields key={profile.logo_url ?? ""} profile={profile} />
                      <Button type="submit" disabled={busy}>Save business profile</Button>
                    </FieldGroup>
                  </form>
                ) : error ? (
                  <Button className="self-start" variant="outline" onClick={() => void loadProfile()}>Retry</Button>
                ) : <Skeleton className="h-28" />
                : panel === "images" ? targets ? (
                  <VendorImages load={readVendorImages} upload={uploadVendorImage} sign={readVendorImageUrl} targets={targets} />
                ) : error ? (
                  <Button className="self-start" variant="outline" onClick={() => void loadImageTargets()}>Retry</Button>
                ) : <Skeleton className="h-28" />
                : panel === "deletion" ? (
                  <form id="vendor-deletion-form" onSubmit={submitDeletion}>
                    <FieldGroup>
                      <Field>
                        <FieldLabel htmlFor="deletion-reason">Reason</FieldLabel>
                        <Input id="deletion-reason" name="reason" required maxLength={500} />
                      </Field>
                    </FieldGroup>
                  </form>
                ) : uploads?.length ? (
                  <ul className="divide-y">
                    {uploads.map(upload => (
                      <li key={upload.uuid} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0 wrap-break-word">{upload.reference} · {upload.kind}</span>
                        <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
                          await retryVendorUpload(upload.uuid)
                          setUploads((await getHeldVendorUploads()).receipts)
                          setMessage("Upload reviewed and applied.")
                        })}>Retry upload</Button>
                      </li>
                    ))}
                  </ul>
                ) : uploads ? (
                  <Empty><EmptyHeader><EmptyDescription>No account-related uploads to review.</EmptyDescription></EmptyHeader></Empty>
                ) : error ? (
                  <Button className="self-start" variant="outline" onClick={() => void loadUploads()}>Retry</Button>
                ) : (
                  <div role="status">
                    <span className="sr-only">Loading held uploads…</span>
                    <Skeleton className="h-20 w-full" aria-hidden="true" />
                  </div>
                )}
              </div>
            </WorkspaceDrawer>
          )}
        </Drawer>
      )}
    </div>
  )
}
