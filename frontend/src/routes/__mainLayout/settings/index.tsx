import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, getHeldVendorUploads, requestVendorDeletion, retryVendorUpload } from "@/lib/api"
import { readSession } from "@/lib/session"

export const Route = createFileRoute("/__mainLayout/settings/")({
  component: Settings,
})

function Settings() {
  const owner = readSession()?.user_data.role_code === "VENDOR_OWNER"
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

  return <div className="space-y-5">
    <h1 className="text-2xl font-bold">Settings</h1>
    <Link to="/settings/color-palette" className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
      Color palette
    </Link>
    {owner && <>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <section className="max-w-xl space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Uploads awaiting account review</h2>
        <Button variant="outline" disabled={busy} onClick={() => void run(async () => setUploads((await getHeldVendorUploads()).receipts))}>Check held uploads</Button>
        {uploads?.length ? <ul className="divide-y">{uploads.map(upload => <li key={upload.uuid} className="flex items-center justify-between gap-3 py-2 text-sm">
          <span>{upload.reference} · {upload.kind}</span>
          <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
            await retryVendorUpload(upload.uuid)
            setUploads((await getHeldVendorUploads()).receipts)
            setMessage("Upload reviewed and applied.")
          })}>Retry upload</Button>
        </li>)}</ul> : uploads && <p className="text-sm text-muted-foreground">No account-related uploads to review.</p>}
      </section>
      <section className="max-w-xl space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Request account deletion</h2>
        <form className="grid gap-3" onSubmit={event => {
          event.preventDefault()
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "")
          void run(async () => {
            await requestVendorDeletion(reason)
            setMessage("Deletion request submitted for platform review.")
          })
        }}>
          <Label htmlFor="deletion-reason">Reason</Label>
          <Input id="deletion-reason" name="reason" required maxLength={500} />
          <Button variant="outline" type="submit" disabled={busy}>Submit request</Button>
        </form>
      </section>
    </>}
  </div>
}
