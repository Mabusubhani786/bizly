import { Outlet, createRootRoute, useLocation } from "@tanstack/react-router"
import { Toaster } from "@/components/ui/toast"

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
    <main className="grid min-h-svh place-items-center bg-background p-5">
      <section className="w-full max-w-md rounded-2xl border bg-card p-6 sm:p-8">
        <h1 className="text-3xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {missingCustomerCode
            ? "The customer code is missing. Open the sign-in link provided by your vendor."
            : "Check the address and try again."}
        </p>
      </section>
    </main>
  )
}
