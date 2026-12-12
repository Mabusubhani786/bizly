import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/about")({
  staticData: { breadcrumb: "About" },
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div>
      <h1 className="text-2xl font-bold">About</h1>
      <p className="mt-2 text-muted-foreground">
        This is the about page.
      </p>
    </div>
  )
}
