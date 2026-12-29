import { Link, createFileRoute } from "@tanstack/react-router"
import { ColorPalette } from "@/components/pages/color-palette"

export const Route = createFileRoute("/color-palette")({
  validateSearch: (search: Record<string, unknown>) => ({
    from: search.from === "platform" || search.from === "settings" ? search.from : undefined,
  }),
  component: StandaloneColorPalette,
})

function StandaloneColorPalette() {
  const { from } = Route.useSearch()
  return (
    <main className="hospitality-page min-h-svh px-4 py-8 sm:px-8">
      <ColorPalette backLink={from && (
        <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          to={from === "platform" ? "/platform/overview" : "/settings"}>
          {from === "platform" ? "Back to Overview" : "Back to Settings"}
        </Link>
      )} />
    </main>
  )
}
