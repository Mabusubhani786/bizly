import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/about")({
  staticData: { breadcrumb: "About" },
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div>
      <h1 className="sr-only">About</h1>
      <p className="mt-2 text-muted-foreground">
        This is the about page.
      </p>
    </div>
  )
}
