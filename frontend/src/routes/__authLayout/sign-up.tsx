import { Link, createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__authLayout/sign-up")({
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-base font-semibold tracking-tight">
          Sign up
        </h1>
        <p className="text-xs text-muted-foreground">
          Create an account to get started.
        </p>
      </div>
      <form className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="name" className="text-xs font-medium">
            Name
          </label>
          <input
            id="name"
            type="text"
            placeholder="John Doe"
            className="flex h-8 w-full rounded-md border bg-transparent px-3 text-xs shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className="text-xs font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            placeholder="m@example.com"
            className="flex h-8 w-full rounded-md border bg-transparent px-3 text-xs shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="password" className="text-xs font-medium">
            Password
          </label>
          <input
            id="password"
            type="password"
            className="flex h-8 w-full rounded-md border bg-transparent px-3 text-xs shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <button
          type="submit"
          className="flex h-8 items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
        >
          Sign up
        </button>
      </form>
      <p className="text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link to="/sign-in" className="underline underline-offset-4 hover:text-primary">
          Sign in
        </Link>
      </p>
    </div>
  )
}
