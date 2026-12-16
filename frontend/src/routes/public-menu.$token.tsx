import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router"
import { getPublicMenu } from "@/lib/api"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { WorkspacePagination } from "@/components/workspace-pagination"

export const Route = createFileRoute("/public-menu/$token")({
  validateSearch: (search: { page?: unknown } & SearchSchemaInput) => ({
    page: typeof search.page === "number" && Number.isSafeInteger(search.page) && search.page > 0 ? search.page : 1,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps, abortController }) => getPublicMenu(params.token, deps.page, abortController.signal),
  pendingComponent: () => <main className="mx-auto max-w-3xl p-6"><Skeleton className="h-48" /></main>,
  errorComponent: () => <main className="mx-auto max-w-3xl p-6"><h1 className="text-xl font-semibold">Menu unavailable</h1></main>,
  component: PublicMenu,
})

function PublicMenu() {
  const menu = Route.useLoaderData()
  const navigate = Route.useNavigate()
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
    {!menu.items.length && <Empty><EmptyHeader><EmptyDescription>No items on this page.</EmptyDescription></EmptyHeader></Empty>}
    <WorkspacePagination pagination={menu.pagination} onPageChange={page => void navigate({ search: { page } })} />
  </main>
}
