import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/home")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard", replace: true })
  },
})
