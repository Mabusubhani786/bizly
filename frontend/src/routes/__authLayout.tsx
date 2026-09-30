import { Outlet, createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__authLayout")({
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <Outlet />
      </div>
    </div>
  )
}
