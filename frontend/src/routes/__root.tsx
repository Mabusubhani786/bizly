import { BizlyIcon } from "@/components/bizly-icon"
import { Link, Outlet, createRootRoute, useLocation } from "@tanstack/react-router"
import { AuthPage } from "@/components/auth/auth-page"
import { buttonVariants } from "@/components/ui/buttonVariants"
import { Toaster } from "@/components/ui/toast"
import { isSessionLive } from "@/lib/session"

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: PageNotFound,
})

function RootComponent() {
  return <Toaster><Outlet /></Toaster>
}

function PageNotFound() {
  const pathname = useLocation({ select: location => location.pathname })
  const missingCustomerCode = /^\/sign-in\/*$/.test(pathname)
  return (
    <AuthPage>
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-4xl leading-tight">Page not found</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {missingCustomerCode
            ? "The customer code is missing. Open the sign-in link provided by your vendor."
            : "Check the address and try again."}
        </p>
        {isSessionLive() && <Link to="/dashboard" className={buttonVariants({ className: "w-full" })}>
          Open dashboard <BizlyIcon name="arrow" data-icon="inline-end" aria-hidden />
        </Link>}
      </div>
    </AuthPage>
  )
}
