import { Card, CardContent } from "@/components/ui/card"
import { Outlet, createFileRoute, redirect } from "@tanstack/react-router"
import { isSessionLive } from "@/lib/session"

export const Route = createFileRoute("/__authLayout")({
  component: RouteComponent,
  // Someone who is already signed in has no business on a sign-in screen — it
  // would let them type credentials over a working session and, worse, would
  // overwrite a good session with a failed one. Bounce them to the app.
  //
  // `isSessionLive`, not `ensureSession`: an auth screen must not fire a network
  // call just to render. A visitor whose access token aged out gets through to
  // the form, and the redirect still happens if they sign in.
  beforeLoad: ({ location }) => {
    if (!['/platform', '/activate'].includes(location.pathname) && isSessionLive()) throw redirect({ to: "/dashboard" })
  },
})

/**
 * Shared shell for every auth screen (sign-in, sign-up, validate).
 *
 * One wordmark and one surface for all three, so a screen only supplies its own
 * heading and form. Built flat — border and background tint, no shadow — to
 * match the Flat Design direction, and centred on `min-h-svh` so the layout
 * still fits when mobile browser chrome expands over the viewport.
 *
 * The wordmark is deliberately quieter than each screen's own `h1`: brand
 * identifies the product, the heading names the task, and the task wins.
 *
 * ponytail: no logo image and no illustration. There is no brand asset in the
 * repo yet, so this is a text wordmark — add an icon once one exists rather
 * than shipping a placeholder graphic that has to be replaced.
 */
function RouteComponent() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted/30 p-4 sm:p-6">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <p className="text-center text-base font-semibold tracking-tight">Bizly</p>

        <Card className="[--card-spacing:--spacing(6)]">
          <CardContent><Outlet /></CardContent>
        </Card>
      </div>
    </div>
  )
}
