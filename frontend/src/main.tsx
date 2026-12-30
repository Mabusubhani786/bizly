import { createRoot } from "react-dom/client"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import { routeTree } from "./routeTree.gen"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Skeleton } from "@/components/ui/skeleton"

import "./index.css"

const router = createRouter({
  routeTree,
  defaultPendingMs: 0,
  defaultPendingMinMs: 0,
  defaultPendingComponent: () => <div role="status" aria-label="Loading page" className="mx-auto grid w-full max-w-5xl gap-4 p-6">
    <Skeleton aria-hidden="true" className="h-6 w-40" />
    <Skeleton aria-hidden="true" className="h-32 w-full" />
  </div>,
  scrollRestoration: true,
  scrollToTopSelectors: ['[data-scroll-restoration-id="workspace-content"]'],
})

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>
  </ThemeProvider>,
)
