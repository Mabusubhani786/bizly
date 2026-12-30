import { createRoot } from "react-dom/client"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import { routeTree } from "./routeTree.gen"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { TooltipProvider } from "@/components/ui/tooltip"
import { PageLoading } from "@/components/loading-layout"

import "./index.css"

const router = createRouter({
  routeTree,
  defaultPendingMs: 0,
  defaultPendingMinMs: 0,
  defaultPendingComponent: PageLoading,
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
