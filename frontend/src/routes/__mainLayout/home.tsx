import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/home")({
  staticData: { breadcrumb: "Home" },
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div>
      <h1 className="text-2xl font-bold">Home</h1>
      <p className="mt-2 text-muted-foreground">
        This is the home page.
      </p>
    </div>
  )
}
