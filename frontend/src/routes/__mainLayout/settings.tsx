import { Outlet, createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/settings")({
  staticData: { breadcrumb: "Settings" },
  component: Outlet,
})
