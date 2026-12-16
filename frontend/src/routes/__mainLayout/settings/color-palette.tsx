import { createFileRoute } from "@tanstack/react-router"
import { ColorPalette } from "@/components/pages/color-palette"
import { WorkspaceCardsSkeleton } from "@/components/pages/platform-page-state"

export const Route = createFileRoute("/__mainLayout/settings/color-palette")({
  staticData: { breadcrumb: "Color palette" },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <WorkspaceCardsSkeleton label="Loading color palette" />,
  component: () => <ColorPalette hideTitle />,
})
