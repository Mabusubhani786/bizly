import { LoadingLayout, SkeletonCards } from "@/components/loading-layout"
import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { getPublicMenu } from "@/lib/api"
import { BizlyBrand } from "@/components/workspace-shell"
import { BizlyIcon } from "@/components/bizly-icon"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { HospitalityFeature } from "@/components/pages/hospitality-feature"
import { WorkspaceSearch } from "@/components/workspace-search"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { WorkspacePagination } from "@/components/workspace-pagination"

export const Route = createFileRoute("/public-menu/$token")({
  validateSearch: (search: { page?: unknown; q?: unknown; category?: unknown } & SearchSchemaInput) => ({
    q: typeof search.q === "string" ? search.q.slice(0, 150) : "",
    category: typeof search.category === "string" ? search.category : "",
    page: typeof search.page === "number" && Number.isSafeInteger(search.page) && search.page > 0 ? search.page : 1,
  }),
  component: PublicMenu,
})

function PublicMenu() {
  const { token } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return <PublicMenuPage key={JSON.stringify([token, search])} token={token} {...search}
    onSearch={next => void navigate({ search: { ...search, ...next } })} />
}

function PublicMenuPage({ token, page, q, category, onSearch }: {
  token: string; page: number; q: string; category: string
  onSearch: (next: Partial<{ page: number; q: string; category: string }>) => void
}) {
  const [menu, setMenu] = useState<Awaited<ReturnType<typeof getPublicMenu>> | null>()
  useEffect(() => {
    const abort = new AbortController()
    void getPublicMenu(token, page, abort.signal, q, category).then(
      result => { if (!abort.signal.aborted) setMenu(result) },
      () => { if (!abort.signal.aborted) setMenu(null) },
    )
    return () => abort.abort()
  }, [token, page, q, category])
  if (menu === undefined) return <main className="hospitality-page min-h-svh">
    <LoadingLayout label="Loading menu" className="menu-public mx-auto">
      <BizlyBrand />
      <div className="flex flex-col gap-2 rounded-card border bg-card p-4">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-2/3 max-w-64" />
      </div>
      <Skeleton className="h-7 w-full max-w-xs" />
      <SkeletonCards image columns="grid-cols-2 lg:grid-cols-3" count={6} />
    </LoadingLayout>
  </main>
  if (!menu) return <main className="mx-auto max-w-3xl p-6"><h1 className="text-xl font-semibold">Menu unavailable</h1></main>
  const currency = /^[A-Z]{3}$/.test(menu.currency) ? new Intl.NumberFormat(undefined, { style: "currency", currency: menu.currency }) : null
  const items = menu.items
  return <main className="hospitality-page min-h-svh">
    <div className="menu-public mx-auto flex flex-col gap-5">
      <BizlyBrand />
      <HospitalityFeature title={menu.name} description={menu.description ?? undefined} artwork="menu" />
      <div className="menu-toolkit">
        {!!menu.categories.length && <ToggleGroup aria-label="Menu category" size="sm" className="menu-categories flex-wrap" variant="outline"
          value={[category ? "category:" + category : "all"]} onValueChange={values => onSearch({ page: 1, category: values[0] === "all" ? "" : values[0]?.slice("category:".length) ?? category })}>
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          {menu.categories.map(name => <ToggleGroupItem key={name} value={"category:" + name}>{name}</ToggleGroupItem>)}
        </ToggleGroup>}
        <WorkspaceSearch label="Search menu" query={q} placeholder="Find an item…"
          onSearch={query => onSearch({ page: 1, q: query })} />
      </div>
      {items.length > 0 ? <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3" aria-label="Menu items">
        {items.map((item, index) => <li key={index} className="min-w-0">
          <Card className="menu-public-card h-full overflow-hidden">
            {item.image_url
              ? <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="menu-item-photo" />
              : <div className="menu-item-photo grid place-items-center bg-secondary"><BizlyIcon name="box" className="size-10 text-primary" /></div>}
            <CardHeader><h2 className="menu-item-name wrap-anywhere">{item.name}</h2></CardHeader>
            {item.description && <CardContent className="text-sm text-muted-foreground wrap-anywhere">{item.description}</CardContent>}
            <CardFooter className="menu-item-price mt-auto font-bold text-primary tabular-nums">
              {currency?.format(item.price_minor / 10 ** menu.exponent) ?? `${item.price_minor} minor units`}
            </CardFooter>
          </Card>
        </li>)}
      </ul> : <Empty><EmptyHeader><EmptyDescription>{q || category ? "No items match these filters." : "No items on this page."}</EmptyDescription></EmptyHeader></Empty>}
      <WorkspacePagination pagination={menu.pagination} onPageChange={next => onSearch({ page: next })} />
    </div>
  </main>
}
