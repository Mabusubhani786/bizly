import { createFileRoute, notFound, stripSearchParams, type SearchSchemaInput } from "@tanstack/react-router"
import { VendorWorkspacePage } from "@/components/pages/vendor-workspace-page"
import { PlatformPageError, WorkspaceCardsSkeleton } from "@/components/pages/platform-page-state"
import { Skeleton } from "@/components/ui/skeleton"
import { WorkspaceTable } from "@/components/workspace-table"
import { WorkspaceTabs } from "@/components/workspace-tabs"
import { LoadingLayout, SkeletonRows } from "@/components/loading-layout"
import { vendorPages, vendorTabs } from "@/config/menu"
import { vendorRecords } from "@/config/vendor-records"

const defaults = { page: 1, q: "", status: "", view: "balances", period: "today", location: "",
  from: "", through: "", actor: "", action: "", newOrder: false } as const

export const Route = createFileRoute("/__mainLayout/workspace/$section")({
  search: { middlewares: [stripSearchParams(defaults)] },
  validateSearch: (search: Partial<Record<keyof typeof defaults, unknown>> & SearchSchemaInput) => ({
    page: typeof search.page === "number" && Number.isSafeInteger(search.page) && search.page > 0 ? search.page : defaults.page,
    q: typeof search.q === "string" ? search.q : defaults.q,
    status: typeof search.status === "string" ? search.status : defaults.status,
    view: search.view === "ledger" ? "ledger" as const : defaults.view,
    period: typeof search.period === "string" ? search.period : defaults.period,
    location: typeof search.location === "string" ? search.location : defaults.location,
    from: typeof search.from === "string" ? search.from : defaults.from,
    through: typeof search.through === "string" ? search.through : defaults.through,
    actor: typeof search.actor === "string" ? search.actor : defaults.actor,
    action: typeof search.action === "string" ? search.action : defaults.action,
    newOrder: search.newOrder === true,
  }),
  beforeLoad: ({ params }) => {
    const workspace = vendorPages.find(page => page.id === params.section)
    if (!workspace || !Object.hasOwn(vendorRecords, params.section)) throw notFound()
    return { workspace }
  },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: PendingVendorWorkspace,
  errorComponent: props => <PlatformPageError {...props} workspace="vendor" />,
  component: VendorWorkspaceRoute,
})

function PendingVendorWorkspace() {
  const { section } = Route.useParams()
  const { account } = Route.useRouteContext()
  const { view } = Route.useSearch()
  const workspace = vendorPages.find(page => page.id === section)
  const config = vendorRecords[section === "inventory" && view === "ledger" ? "inventoryLedger" : section]
  if (!workspace || !config) return <WorkspaceCardsSkeleton label="Loading workspace" />
  const tabs = account && vendorTabs(account, workspace)
  const searchInTabs = tabs && tabs.pages?.length && section !== "imports" && section !== "cash"
  const search = config.searchPlaceholder && <Skeleton aria-hidden="true" className="h-9 w-full max-w-md rounded-control sm:h-7" />

  return <div className="flex flex-col gap-4">
    <WorkspaceTabs {...tabs} label={workspace.label} activePath={workspace.path} toolbar={searchInTabs ? search : undefined} />
    {!searchInTabs && search}
    {section === "notifications" ? <LoadingLayout label="Loading notifications"><SkeletonRows count={3} /></LoadingLayout>
      : <WorkspaceTable label={workspace.label}
        columns={config.columns.map(({ key, label, className }) => ({ key, label, className, cell: () => null }))}
        rowKey={(_, index) => index} />}
  </div>
}

function VendorWorkspaceRoute() {
  const { workspace, account } = Route.useRouteContext()
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  return <VendorWorkspacePage key={workspace.id} workspace={workspace} account={account} filters={filters}
    setFilters={patch => void navigate({ search: previous => ({ ...previous, ...patch }), resetScroll: false })} />
}
