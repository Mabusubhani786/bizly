import { Link, createFileRoute } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { canOpenPage, vendorPages, workspaceIcon } from "@/config/menu"

export const Route = createFileRoute("/__mainLayout/home")({
  staticData: { breadcrumb: "Home" },
  component: RouteComponent,
})

function RouteComponent() {
  const { account } = Route.useRouteContext()
  const pages = vendorPages.filter(page => page.id !== "home" && !page.hidden && canOpenPage(account, page))
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Home</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
        {pages.map(page => {
          const Icon = workspaceIcon(page)
          return <Card key={page.id}>
            <CardHeader><CardTitle className="flex items-center gap-2"><Icon className="size-4" aria-hidden />{page.label}</CardTitle></CardHeader>
            <CardContent><Button variant="outline" render={<Link to={page.path} />} nativeButton={false}>
              Open {page.label.toLowerCase()}
            </Button></CardContent>
          </Card>
        })}
      </div>
    </div>
  )
}
