import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/settings")({
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div>
      <h1 className="text-2xl font-bold">Settings</h1>
      <p className="mt-2 text-muted-foreground">
        This is the settings page.
      </p>
    </div>
  )
}
