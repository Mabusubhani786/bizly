import { createFileRoute, notFound } from "@tanstack/react-router"
import { VendorWorkspacePage } from "@/components/pages/vendor-workspace-page"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
import { vendorPages } from "@/config/menu"
import { vendorRecords } from "@/config/vendor-records"

export const Route = createFileRoute("/__mainLayout/workspace/$section")({
  beforeLoad: ({ params }) => {
    const workspace = vendorPages.find(page => page.id === params.section)
    if (!workspace || !Object.hasOwn(vendorRecords, params.section)) throw notFound()
    return { workspace }
  },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <PlatformPageSkeleton page="Workspace" />,
  errorComponent: props => <PlatformPageError {...props} workspace="vendor" />,
  component: VendorWorkspaceRoute,
})

function VendorWorkspaceRoute() {
  const { workspace, account } = Route.useRouteContext()
  return <VendorWorkspacePage key={workspace.id} workspace={workspace} account={account} />
}
