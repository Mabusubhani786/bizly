import { createFileRoute } from "@tanstack/react-router"
import { getPublicMenu } from "@/lib/api"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export const Route = createFileRoute("/public-menu/$token")({
  loader: ({ params }) => getPublicMenu(params.token),
  pendingComponent: () => <main className="mx-auto max-w-3xl p-6"><Skeleton className="h-48" /></main>,
  errorComponent: () => <main className="mx-auto max-w-3xl p-6"><h1 className="text-xl font-semibold">Menu unavailable</h1></main>,
  component: PublicMenu,
})

function PublicMenu() {
  const menu = Route.useLoaderData()
  const currency = /^[A-Z]{3}$/.test(menu.currency) ? new Intl.NumberFormat(undefined, { style: "currency", currency: menu.currency }) : null
  return <main className="mx-auto max-w-3xl space-y-5 p-6">
    <h1 className="text-2xl font-semibold">{menu.name}</h1>
    {menu.description && <p>{menu.description}</p>}
    <ul className="grid gap-3 sm:grid-cols-2">
      {menu.items.map((item, index) => <li key={index}><Card><CardContent className="space-y-2">
        {item.image_url && <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-video w-full rounded-md object-cover" />}
        <h2 className="font-semibold">{item.name}</h2>
        {item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}
        <p>{currency?.format(item.price_minor / 10 ** menu.exponent) ?? `${item.price_minor} minor units`}</p>
      </CardContent></Card></li>)}
    </ul>
  </main>
}
