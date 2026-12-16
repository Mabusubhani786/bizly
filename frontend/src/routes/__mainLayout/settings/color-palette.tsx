import { createFileRoute } from "@tanstack/react-router"
import { ColorPalette } from "@/components/pages/color-palette"

export const Route = createFileRoute("/__mainLayout/settings/color-palette")({
  staticData: { breadcrumb: "Color palette" },
  component: () => <ColorPalette hideTitle />,
})
