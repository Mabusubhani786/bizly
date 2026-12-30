import { BizlyIcon } from "@/components/bizly-icon"
import { toast } from "@/components/ui/toast"
import { useRef, useState } from "react"
import { FileSpreadsheet } from "lucide-react"
import { cn } from "cn"
import {
  Attachment, AttachmentAction, AttachmentActions, AttachmentContent, AttachmentDescription,
  AttachmentMedia, AttachmentTitle, AttachmentTrigger,
} from "@/components/ui/attachment"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { Spinner } from "@/components/ui/spinner"
import { Stepper } from "@/components/ui/stepper"
import { WorkspaceTable } from "@/components/workspace-table"
import {
  catalogImportApi, downloadImportCsv, importFileExtensions, importSteps, prepareCatalogImport,
  type ImportPreview, type ImportResult,
} from "@/lib/catalog-import"
import { readSession } from "@/lib/session"

type Outcome = { kind: "skipped" } | { kind: "imported"; result: ImportResult; saved: number }
type Review = { preview: ImportPreview; payload: Awaited<ReturnType<typeof prepareCatalogImport>> }

export function CatalogImport({ locations, onImported }: {
  locations: { uuid: string; name: string }[]
  onImported: () => void
}) {
  const [stepIndex, setStepIndex] = useState(0)
  const [outcomes, setOutcomes] = useState<Partial<Record<number, Outcome>>>({})
  const [file, setFile] = useState<File>()
  const [bundle, setBundle] = useState<File>()
  const [location, setLocation] = useState("")
  const [review, setReview] = useState<Review>()
  const [correcting, setCorrecting] = useState(false)
  const [busy, setBusy] = useState<"preview" | "commit">()
  const heading = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const chooseFile = useRef<HTMLButtonElement>(null)
  const session = readSession()
  const vendor = session?.decode_token.vendor_name || session?.customer_code
  const step = importSteps[stepIndex]
  const complete = stepIndex === importSteps.length
  const currentFile = file ?? bundle
  const outcome = outcomes[stepIndex]
  const result = !correcting && outcome?.kind === "imported" ? outcome.result : undefined
  const preview = review?.preview
  const needsLocation = step?.entity === "products" || step?.entity === "inventory"
  const invalid = preview?.rows.filter(row => row.error).length ?? 0
  const canImport = preview && preview.total > invalid && !result
  const fileLocked = Boolean(busy || result)
  const importedTypes = Object.values(outcomes).filter(item => item?.kind === "imported").length
  const stage = result || complete ? 2 : review || busy === "preview" ? 1 : 0

  function goTo(index: number) {
    setStepIndex(index)
    setFile(undefined)
    setReview(undefined)
    setCorrecting(false)
    requestAnimationFrame(() => heading.current?.focus())
  }

  function skip() {
    setOutcomes(current => ({ ...current, [stepIndex]: current[stepIndex] ?? { kind: "skipped" } }))
    goTo(stepIndex + 1)
  }

  async function reviewFile() {
    if (!currentFile || !step || busy) return
    setBusy("preview")
    setReview(undefined)
    try {
      const payload = await prepareCatalogImport(currentFile, step.entity, needsLocation ? location : "")
      const preview = await catalogImportApi.preview(payload)
      if (preview.bundle) setBundle(currentFile)
      setReview({ preview, payload })
    } catch (error) {
      toast.add({ title: error instanceof Error ? error.message : "Could not preview the file. Try again.", type: "error" })
    } finally { setBusy(undefined) }
  }

  async function commit() {
    if (!review || !canImport || busy) return
    setBusy("commit")
    try {
      const result = await catalogImportApi.commit(review.payload)
      const previousSaved = outcome?.kind === "imported" ? outcome.saved : 0
      const saved = outcome?.kind === "imported" && outcome.result.uuid === result.uuid
        ? previousSaved : previousSaved + result.total - result.failed
      setOutcomes(current => ({ ...current, [stepIndex]: { kind: "imported", result, saved } }))
      setCorrecting(false)
      const type = result.failed === 0 ? "success" : result.failed === result.total ? "error" : "warning"
      toast.add({
        title: `${step.label} import finished.`,
        description: `${result.total - result.failed} saved · ${result.failed} failed.`,
        type,
      })
      onImported()
    } catch (error) {
      toast.add({ title: error instanceof Error ? error.message : "Could not import the file. Try again.", type: "error" })
    } finally { setBusy(undefined) }
  }

  function changeFile() {
    setFile(undefined)
    setBundle(undefined)
    setReview(undefined)
    requestAnimationFrame(() => chooseFile.current?.focus())
  }

  const shownRows = result?.rows.filter(row => row.error) ?? preview?.rows ?? []
  const rows = [...shownRows].sort((a, b) => Number(Boolean(b.error)) - Number(Boolean(a.error)))

  return <section aria-labelledby="import-step-title" className="catalog-import workspace-stack flex flex-col">
    <Card className="import-sequence">
      <CardHeader><CardTitle>Catalog import sequence</CardTitle>
        <CardDescription>{importedTypes} of {importSteps.length} types imported</CardDescription>
      </CardHeader>
      <CardContent>
        <Progress value={importedTypes} max={importSteps.length} aria-label="Imported catalog types" />
        <Stepper aria-label="Import steps" className="import-stepper" currentStep={stepIndex} onStepClick={busy ? undefined : goTo}
          steps={importSteps.map((item, index) => ({ id: item.entity, label: item.label, skipped: outcomes[index]?.kind === "skipped" }))} />
      </CardContent>
    </Card>

    <Card className="import-workbench">
      <CardHeader className="import-workbench-head">
        {step && <CardDescription>Step {stepIndex + 1} of {importSteps.length}</CardDescription>}
        <CardTitle><h2 ref={heading} tabIndex={-1} id="import-step-title" className="text-xl font-semibold tracking-tight">
          {step ? step.label + " import" : "Import summary"}
        </h2></CardTitle>
        {complete && <CardDescription>Review the results below. Row reports are available in Import history.</CardDescription>}
      </CardHeader>
      {step && <div className="import-batch">
        <div className="flex items-center justify-between gap-2"><h3>Batch workflow</h3><small>Stage {stage + 1} of 3</small></div>
        <Stepper aria-label="Batch workflow" className="import-stepper import-batch-stepper" currentStep={stage}
          steps={[{ id: "upload", label: "Upload file" }, { id: "review", label: "Validate & review" }, { id: "complete", label: "Complete" }]} />
      </div>}
      {complete ? <>
        <CardContent>
          <ul className="flex flex-col gap-3" aria-label="Results by step">
            {importSteps.map(({ label, entity }, index) => {
              const item = outcomes[index]
              return <li key={entity} className="flex flex-wrap justify-between gap-2 border-b pb-2 last:border-0">
                <span className="font-medium">{label}</span>
                <span>{item?.kind === "imported" ? `${item.saved} saved, ${item.result.failed} failed in the last upload` : "Skipped"}</span>
              </li>
            })}
          </ul>
        </CardContent>
        <CardFooter>
          <Button type="button" variant="outline" onClick={() => { setBundle(undefined); setLocation(""); setOutcomes({}); goTo(0) }}>Start another import</Button>
        </CardFooter>
      </> : step && <>
        <CardContent className="flex flex-col gap-4" aria-busy={Boolean(busy)}>
          <div className="import-preparation">
          <FieldGroup className="import-upload">
            <Field data-disabled={fileLocked || undefined}>
              <FieldLabel htmlFor="catalog-import-picker">Import file</FieldLabel>
              <Input ref={input} hidden type="file" aria-label="Import file" accept={importFileExtensions} disabled={fileLocked}
                onChange={event => {
                  const selected = event.currentTarget.files?.[0]
                  if (!selected) return
                  event.currentTarget.value = ""
                  setFile(selected)
                  setReview(undefined)
                }} />
              <Attachment className="min-h-24 w-full flex-nowrap border-dashed bg-background p-4" state={busy === "commit" ? "uploading" : busy === "preview" ? "processing"
                : currentFile ? "done" : "idle"}>
                <AttachmentMedia>{busy ? <Spinner aria-hidden /> : currentFile ? <FileSpreadsheet aria-hidden /> : <BizlyIcon name="download" aria-hidden />}</AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle title={currentFile?.name}>{currentFile?.name ?? "Choose file"}</AttachmentTitle>
                  <AttachmentDescription>{busy === "preview" ? "Checking file…" : busy === "commit" ? "Importing rows…"
                    : currentFile ? file ? `${Math.max(1, Math.ceil(currentFile.size / 1024))} KB` : "Using the JSON file from the previous step"
                    : "Browse your device"}</AttachmentDescription>
                </AttachmentContent>
                <AttachmentTrigger id="catalog-import-picker" ref={chooseFile} aria-label={currentFile ? "Replace import file" : "Choose import file"}
                  aria-describedby="catalog-import-formats"
                  disabled={fileLocked} className="cursor-pointer disabled:cursor-default" onClick={() => input.current?.click()} />
                {currentFile && !fileLocked && <AttachmentActions>
                  <AttachmentAction type="button" size="icon-sm" aria-label="Remove import file" onClick={changeFile}><BizlyIcon name="close" aria-hidden /></AttachmentAction>
                </AttachmentActions>}
              </Attachment>
              <FieldDescription id="catalog-import-formats">CSV, XLS, XLSX, or JSON. Up to 512 KB. For Excel, use the first worksheet.</FieldDescription>
            </Field>
            {needsLocation && <Field>
              <FieldLabel htmlFor="catalog-import-location">Stock location</FieldLabel>
              <WorkspaceCombobox id="catalog-import-location" placeholder="Choose an import location" value={location} disabled={Boolean(busy || result)}
                onValueChange={value => { setLocation(value); setReview(undefined) }}
                options={[{ value: "", label: "Default location" }, ...locations.map(site => ({ value: site.uuid, label: site.name }))]} />
              <FieldDescription>{step.entity === "inventory" ? "Counts replace the on-hand quantity. Opening counts in a catalog JSON only apply where stock history is empty." : "Applies when your file includes opening stock."}</FieldDescription>
            </Field>}
          </FieldGroup>
          <section className="import-guidance" aria-label="Prepare your file">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">Prepare your file</h3>
              <Button type="button" variant="outline" onClick={() => downloadImportCsv(`${step.entity}-template.csv`, step.columns, [step.example])}>
                <BizlyIcon name="download" data-icon="inline-start" /> Download template
              </Button>
            </div>
            <p>{step.hint}</p>
            <ul aria-label="Sample columns" className="flex flex-wrap gap-1">
              {step.columns.map(column => <li key={column}>{column}</li>)}
            </ul>
          </section>
          </div>
          {!result && preview && <p role="status" className="text-sm">{preview.absent ? "This JSON file has no data for this step. Choose another file or skip it."
              : preview.total ? `${preview.total} rows found${invalid ? `, ${invalid} need attention` : ""}. Review the file before importing.`
              : "No rows found. Add rows to the file and preview it again."}</p>}
          {!!rows.length && <div className="flex min-w-0 flex-col gap-2">
            <WorkspaceTable label={result ? "Failed import rows" : "Preview rows"}
              rows={rows.slice(0, 15)} rowKey={row => row.row_number} columns={[
                { key: "row", label: "Row", cell: row => row.row_number },
                { key: "key", label: "Name or SKU", className: "whitespace-normal wrap-anywhere", cell: row => row.natural_key || "—" },
                { key: "status", label: "Status", className: "whitespace-normal", cell: row =>
                  <span className={cn(row.error && "text-destructive")}>{row.error || "Ready to check"}</span> },
              ]} />
            {rows.length > 15 && <p className="text-sm text-muted-foreground">Showing 15 of {rows.length} rows.</p>}
          </div>}
          {canImport && vendor && <p className="break-words text-sm text-muted-foreground">Import destination <strong>{vendor}</strong></p>}
        </CardContent>
        <CardFooter className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {stepIndex > 0 && <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => goTo(stepIndex - 1)}>Back</Button>}
            {result ? <>
              {result.failed > 0 && <Button type="button" variant="outline" onClick={() => { setCorrecting(true); changeFile() }}>Upload correction</Button>}
              <Button type="button" onClick={() => goTo(stepIndex + 1)}>{stepIndex === importSteps.length - 1 ? "Review results" : "Next step"}
                <BizlyIcon name="arrow" aria-hidden data-icon="inline-end" />
              </Button>
            </> : <>
              <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={skip}>Skip step</Button>
              {canImport ? <Button type="button" disabled={Boolean(busy)} onClick={() => void commit()}>
                {busy === "commit" && <Spinner aria-hidden data-icon="inline-start" />}{busy === "commit" ? "Importing…" : "Import rows"}
              </Button> : <Button type="button" disabled={!currentFile || Boolean(busy)} onClick={() => void reviewFile()}>
                {busy === "preview" && <Spinner aria-hidden data-icon="inline-start" />}{busy === "preview" ? "Checking file…" : "Preview file"}
              </Button>}
            </>}
          </div>
        </CardFooter>
      </>}
    </Card>
  </section>
}
