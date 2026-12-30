import { AuthPage } from "@/components/auth/auth-page"
import { Outlet, createFileRoute, redirect, useMatch } from "@tanstack/react-router"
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

function RouteComponent() {
  const platformSignIn = useMatch({ from: "/__authLayout/platform", shouldThrow: false, select: () => true })
  return platformSignIn ? <Outlet /> : <AuthPage><Outlet /></AuthPage>
}
