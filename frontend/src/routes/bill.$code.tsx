import { LoadingLayout, SkeletonRows } from "@/components/loading-layout"
import { Link, createFileRoute, redirect } from "@tanstack/react-router"
import { Printer } from "lucide-react"
import { BizlyIcon } from "@/components/bizly-icon"
import { ensureSession, getVendorReceipt } from "@/lib/api"
import { signInPath } from "@/lib/session"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/buttonVariants"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { ShareQr } from "@/components/ui/share-qr"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { recordLabel } from "@/config/vendor-records"

export const Route = createFileRoute("/bill/$code")({
  beforeLoad: async ({ params }) => {
    if (!await ensureSession()) {
      if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.code)) {
        sessionStorage.setItem("bizly.pending-bill-code", params.code)
      }
      throw redirect({ to: signInPath() })
    }
  },
  loader: ({ params, abortController }) => getVendorReceipt(params.code, abortController.signal),
  pendingComponent: () => <main className="hospitality-page min-h-svh p-4 sm:p-8">
    <LoadingLayout label="Loading bill" className="mx-auto max-w-xl">
      <div className="flex justify-between gap-2">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-7 w-28" />
      </div>
      <Card className="bill-paper"><CardContent className="flex flex-col gap-3 p-0">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-48 max-w-full" />
        <SkeletonRows count={3} />
        <Skeleton className="ml-auto h-3 w-20" />
      </CardContent></Card>
    </LoadingLayout>
  </main>,
  errorComponent: () => <main className="mx-auto max-w-xl space-y-4 p-6">
    <h1 className="text-xl font-semibold">Bill unavailable</h1>
    <p>Check the vendor workspace or try again after the sale has synced.</p>
    <Link to="/workspace/$section" params={{ section: "orders" }} className="underline">Open orders</Link>
  </main>,
  component: Bill,
})

function Bill() {
  const { code } = Route.useParams()
  const bill = Route.useLoaderData()
  const formatter = new Intl.NumberFormat(undefined, { style: "currency", currency: bill.currencyCode })
  const money = (amount: number) => formatter.format(amount / 10 ** bill.currencyExponent)
  return <main className="hospitality-page min-h-svh p-4 sm:p-8 print:min-h-0 print:p-0">
    <div className="mx-auto flex max-w-xl flex-col gap-4 print:max-w-none">
    <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
      <Link to="/workspace/$section" params={{ section: "orders" }} className={buttonVariants({ variant: "outline" })}>
        <BizlyIcon name="arrow" className="rotate-180" data-icon="inline-start" /> Back to orders
      </Link>
      <Button onClick={() => window.print()}><Printer data-icon="inline-start" aria-hidden /> Print or save PDF</Button>
    </div>
    <Card className="bill-paper"><CardContent className="space-y-4 p-0">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Bill {bill.number}</h1>
        <p className="text-sm text-muted-foreground">{bill.location.name} · {new Date(bill.confirmedAt).toLocaleString()}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">Payment status <Badge variant="secondary">{recordLabel(bill.settlementStatus)}</Badge>
          {bill.paymentMethods.length > 0 && <span className="text-muted-foreground">{bill.paymentMethods.join(", ")}</span>}
        </div>
      </header>
      <Table className="tabular-nums">
        <TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Quantity</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
        <TableBody>{bill.items.map(item => <TableRow key={item.id}>
          <TableCell className="whitespace-normal">
            <span className="font-medium">{item.name}</span>
            {item.unit_price_minor != null && <span className="block text-xs text-muted-foreground">{money(item.unit_price_minor)} each</span>}
          </TableCell>
          <TableCell>{item.qty}</TableCell>
          <TableCell className="text-right">{money(item.unit_price_minor == null ? item.total_minor : item.qty * item.unit_price_minor)}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
      {bill.totals && <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t pt-4 text-sm tabular-nums">
        <dt>Subtotal</dt><dd className="text-right">{money(bill.totals.subtotal_minor)}</dd>
        {bill.totals.discount_minor !== 0 && <><dt>Discount</dt><dd className="text-right">{money(-bill.totals.discount_minor)}</dd></>}
        {bill.totals.charge_minor !== 0 && <><dt>Charges</dt><dd className="text-right">{money(bill.totals.charge_minor)}</dd></>}
        {bill.totals.tax_minor !== 0 && <><dt>Tax</dt><dd className="text-right">{money(bill.totals.tax_minor)}</dd></>}
        <dt className="border-t pt-2 font-semibold">Total</dt><dd className="border-t pt-2 text-right text-lg font-semibold">{money(bill.totals.grand_minor)}</dd>
      </dl>}
      <div className="flex justify-center border-t pt-4"><ShareQr value={window.location.origin + "/bill/" + encodeURIComponent(code)} label="Bill retrieval QR code" /></div>
    </CardContent></Card>
    </div>
  </main>
}
