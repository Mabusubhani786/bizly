import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router"
import { getPublicMenu } from "@/lib/api"
import { Utensils } from "lucide-react"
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
  return <main className="mx-auto flex max-w-2xl flex-col gap-5 p-4 sm:p-8">
    <header className="flex flex-col gap-2 rounded-xl border bg-card p-5 sm:p-6">
      <h1 className="font-display text-4xl leading-none wrap-anywhere sm:text-5xl">{menu.name}</h1>
      {menu.description && <p className="text-sm text-muted-foreground wrap-anywhere">{menu.description}</p>}
      {currency && <p className="mt-2 flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
        <Utensils className="size-4" aria-hidden /> Prices in {menu.currency}
      </p>}
    </header>
    {!!menu.items.length && <ul className="divide-y rounded-xl border bg-card" aria-label="Menu items">
      {menu.items.map((item, index) => <li key={index} className="flex min-w-0 items-start gap-3 p-3 sm:gap-4 sm:p-4">
        {item.image_url && <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-16 shrink-0 rounded-lg object-cover sm:size-20" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="font-semibold wrap-anywhere">{item.name}</h2>
            <p className="font-semibold text-primary tabular-nums">{currency?.format(item.price_minor / 10 ** menu.exponent) ?? `${item.price_minor} minor units`}</p>
          </div>
          {item.description && <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">{item.description}</p>}
        </div>
      </li>)}
    </ul>}
    {!menu.items.length && <Empty><EmptyHeader><EmptyDescription>No items on this page.</EmptyDescription></EmptyHeader></Empty>}
    <WorkspacePagination pagination={menu.pagination} onPageChange={page => void navigate({ search: { page } })} />
  </main>
}
