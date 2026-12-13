import { Link, createFileRoute, redirect } from "@tanstack/react-router"
import { ensureSession, getVendorReceipt } from "@/lib/api"
import { signInPath } from "@/lib/session"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ShareQr } from "@/components/ui/share-qr"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export const Route = createFileRoute("/bill/$code")({
  beforeLoad: async ({ params }) => {
    if (!await ensureSession()) {
      if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.code)) {
        sessionStorage.setItem("bizly.pending-bill-code", params.code)
      }
      throw redirect({ to: signInPath() })
    }
  },
  loader: ({ params }) => getVendorReceipt(params.code),
  pendingComponent: () => <main className="mx-auto max-w-xl p-6"><Skeleton className="h-48" /></main>,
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
  return <main className="mx-auto max-w-xl space-y-4 p-6 print:max-w-none print:p-0">
    <div className="flex items-center justify-between gap-2 print:hidden">
      <Link to="/workspace/$section" params={{ section: "orders" }} className="underline">Back to orders</Link>
      <Button onClick={() => window.print()}>Print or save PDF</Button>
    </div>
    <Card><CardContent className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Bill {bill.number}</h1>
        <p>{bill.location.name} · {new Date(bill.confirmedAt).toLocaleString()}</p>
        <p>Payment {bill.settlementStatus}{bill.paymentMethods.length > 0 ? " · " + bill.paymentMethods.join(", ") : ""}</p>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Quantity</TableHead><TableHead>Amount</TableHead></TableRow></TableHeader>
        <TableBody>{bill.items.map(item => <TableRow key={item.id}>
          <TableCell>{item.name}</TableCell><TableCell>{item.qty}</TableCell><TableCell>{money(item.total_minor)}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
      {bill.totals && <p className="font-semibold">Total {money(bill.totals.grand_minor)}</p>}
      <ShareQr value={window.location.origin + "/bill/" + encodeURIComponent(code)} label="Bill retrieval QR code" />
    </CardContent></Card>
  </main>
}
