import { useRef, useState } from "react"
import { ArrowRight, Download, FileSpreadsheet, FileUp, X } from "lucide-react"
import { cn } from "cn"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Attachment, AttachmentAction, AttachmentActions, AttachmentContent, AttachmentDescription,
  AttachmentMedia, AttachmentTitle, AttachmentTrigger,
} from "@/components/ui/attachment"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Stepper } from "@/components/ui/stepper"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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
  const [error, setError] = useState("")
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

  function goTo(index: number) {
    setStepIndex(index)
    setFile(undefined)
    setReview(undefined)
    setCorrecting(false)
    setError("")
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
    setError("")
    try {
      const payload = await prepareCatalogImport(currentFile, step.entity, needsLocation ? location : "")
      const preview = await catalogImportApi.preview(payload)
      if (preview.bundle) setBundle(currentFile)
      setReview({ preview, payload })
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not preview the file. Try again.")
    } finally { setBusy(undefined) }
  }

  async function commit() {
    if (!review || !canImport || busy) return
    setBusy("commit")
    setError("")
    try {
      const result = await catalogImportApi.commit(review.payload)
      const previousSaved = outcome?.kind === "imported" ? outcome.saved : 0
      const saved = outcome?.kind === "imported" && outcome.result.uuid === result.uuid
        ? previousSaved : previousSaved + result.total - result.failed
      setOutcomes(current => ({ ...current, [stepIndex]: { kind: "imported", result, saved } }))
      setCorrecting(false)
      onImported()
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not import the file. Try again.")
    } finally { setBusy(undefined) }
  }

  function changeFile() {
    setFile(undefined)
    setBundle(undefined)
    setReview(undefined)
    setError("")
    requestAnimationFrame(() => chooseFile.current?.focus())
  }

  const shownRows = result?.rows.filter(row => row.error) ?? preview?.rows ?? []
  const rows = [...shownRows].sort((a, b) => Number(Boolean(b.error)) - Number(Boolean(a.error)))

  return <section aria-labelledby="import-step-title" className="flex flex-col gap-6">
    <Stepper aria-label="Import steps" currentStep={stepIndex} onStepClick={busy ? undefined : goTo}
      steps={importSteps.map((item, index) => ({ id: item.entity, label: item.label, skipped: outcomes[index]?.kind === "skipped" }))} />

    <Card>
      <CardHeader>
        <CardTitle><h2 ref={heading} tabIndex={-1} id="import-step-title" className="text-xl font-semibold tracking-tight">
          {step?.label ?? "Import summary"}
        </h2></CardTitle>
        <CardDescription>{step?.hint ?? "Review the results below. Row reports are available in Import history."}</CardDescription>
      </CardHeader>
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
          <FieldGroup className="gap-4">
            <Field data-disabled={fileLocked || undefined} data-invalid={Boolean(error && currentFile) || undefined}>
              <FieldLabel htmlFor="catalog-import-picker">Import file</FieldLabel>
              <input ref={input} hidden type="file" aria-label="Import file" accept={importFileExtensions} disabled={fileLocked}
                onChange={event => {
                  const selected = event.currentTarget.files?.[0]
                  if (!selected) return
                  event.currentTarget.value = ""
                  setFile(selected)
                  setReview(undefined)
                  setError("")
                }} />
              <Attachment className="w-full flex-nowrap" state={busy === "commit" ? "uploading" : busy === "preview" ? "processing"
                : error && currentFile ? "error" : currentFile ? "done" : "idle"}>
                <AttachmentMedia>{busy ? <Spinner aria-hidden /> : currentFile ? <FileSpreadsheet aria-hidden /> : <FileUp aria-hidden />}</AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle title={currentFile?.name}>{currentFile?.name ?? "Choose file"}</AttachmentTitle>
                  <AttachmentDescription>{busy === "preview" ? "Checking file…" : busy === "commit" ? "Importing rows…"
                    : currentFile ? file ? `${Math.max(1, Math.ceil(currentFile.size / 1024))} KB` : "Using the JSON file from the previous step"
                    : "Browse your device"}</AttachmentDescription>
                </AttachmentContent>
                <AttachmentTrigger id="catalog-import-picker" ref={chooseFile} aria-label={currentFile ? "Replace import file" : "Choose import file"}
                  aria-describedby="catalog-import-formats" aria-invalid={Boolean(error && currentFile) || undefined}
                  disabled={fileLocked} className="cursor-pointer disabled:cursor-default" onClick={() => input.current?.click()} />
                {currentFile && !fileLocked && <AttachmentActions>
                  <AttachmentAction type="button" size="icon-lg" aria-label="Remove import file" onClick={changeFile}><X aria-hidden /></AttachmentAction>
                </AttachmentActions>}
              </Attachment>
              <FieldDescription id="catalog-import-formats">CSV, XLS, XLSX, or JSON. Up to 512 KB. For Excel, use the first worksheet.</FieldDescription>
            </Field>
            {needsLocation && <Field>
              <FieldLabel htmlFor="catalog-import-location">Stock location</FieldLabel>
              <NativeSelect id="catalog-import-location" value={location} disabled={Boolean(busy || result)} className="min-h-11 w-full"
                onChange={event => { setLocation(event.target.value); setReview(undefined); setError("") }}>
                <NativeSelectOption value="">Default location</NativeSelectOption>
                {locations.map(site => <NativeSelectOption key={site.uuid} value={site.uuid}>{site.name}</NativeSelectOption>)}
              </NativeSelect>
              <FieldDescription>{step.entity === "inventory" ? "Counts replace the on-hand quantity. Opening counts in a catalog JSON only apply where stock history is empty." : "Applies when your file includes opening stock."}</FieldDescription>
            </Field>}
          </FieldGroup>
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          {result ? <p role="status" className="text-sm"><strong>{result.total - result.failed} saved</strong> · {result.failed} failed.
            {result.failed > 0 && " Correct the failed rows and upload them again."}</p>
            : preview && <p role="status" className="text-sm">{preview.absent ? "This JSON file has no data for this step. Choose another file or skip it."
              : preview.total ? `${preview.total} rows found${invalid ? `, ${invalid} need attention` : ""}. Review the file before importing.`
              : "No rows found. Add rows to the file and preview it again."}</p>}
          {!!rows.length && <div className="flex flex-col gap-2 rounded-lg border">
            <Table aria-label={result ? "Failed import rows" : "Preview rows"}>
              <TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Name or SKU</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>{rows.slice(0, 15).map(row => <TableRow key={row.row_number}>
                <TableCell>{row.row_number}</TableCell><TableCell className="whitespace-normal break-all">{row.natural_key || "—"}</TableCell>
                <TableCell className={cn("whitespace-normal", row.error && "text-destructive")}>{row.error || "Ready to check"}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
            {rows.length > 15 && <p className="px-3 pb-2 text-muted-foreground">Showing 15 of {rows.length} rows.</p>}
          </div>}
          {canImport && vendor && <p className="break-words text-sm text-muted-foreground">Import destination <strong>{vendor}</strong></p>}
        </CardContent>
        <CardFooter className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => downloadImportCsv(`${step.entity}-template.csv`, step.columns, [step.example])}>
            <Download aria-hidden data-icon="inline-start" /> Download template
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {stepIndex > 0 && <Button type="button" variant="ghost" className="min-h-11" disabled={Boolean(busy)} onClick={() => goTo(stepIndex - 1)}>Back</Button>}
            {result ? <>
              {result.failed > 0 && <Button type="button" variant="outline" className="min-h-11" onClick={() => { setCorrecting(true); changeFile() }}>Upload correction</Button>}
              <Button type="button" className="min-h-11" onClick={() => goTo(stepIndex + 1)}>{stepIndex === importSteps.length - 1 ? "Review results" : "Next step"}
                <ArrowRight aria-hidden data-icon="inline-end" />
              </Button>
            </> : <>
              <Button type="button" variant="ghost" className="min-h-11" disabled={Boolean(busy)} onClick={skip}>Skip step</Button>
              {canImport ? <Button type="button" className="min-h-11" disabled={Boolean(busy)} onClick={() => void commit()}>
                {busy === "commit" && <Spinner aria-hidden data-icon="inline-start" />}{busy === "commit" ? "Importing…" : "Import rows"}
              </Button> : <Button type="button" className="min-h-11" disabled={!currentFile || Boolean(busy)} onClick={() => void reviewFile()}>
                {busy === "preview" && <Spinner aria-hidden data-icon="inline-start" />}{busy === "preview" ? "Checking file…" : "Preview file"}
              </Button>}
            </>}
          </div>
        </CardFooter>
      </>}
    </Card>
  </section>
}
