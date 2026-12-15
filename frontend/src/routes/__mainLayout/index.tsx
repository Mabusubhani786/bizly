import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/__mainLayout/")({
  loader: () => {
    throw redirect({ to: "/dashboard" })
  },
})
