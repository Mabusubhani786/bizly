import { HospitalityFeature } from "@/components/pages/hospitality-feature"
import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/about")({
  staticData: { breadcrumb: "About" },
  component: RouteComponent,
})

function RouteComponent() {
  return <HospitalityFeature title="About Bizly" artwork="dashboard"
    description="Point of sale and operations for independent food businesses. Manage orders, menus, stock, and cash across your locations." />
}
