import { Link, createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/__authLayout/validate")({
  component: RouteComponent,
})

function RouteComponent() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-base font-semibold tracking-tight">
          Verify your email
        </h1>
        <p className="text-xs text-muted-foreground">
          Enter the 6-digit code sent to your email.
        </p>
      </div>
      <form className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="code" className="text-xs font-medium">
            Verification code
          </label>
          <input
            id="code"
            type="text"
            placeholder="000000"
            maxLength={6}
            className="flex h-8 w-full rounded-md border bg-transparent px-3 text-xs shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <button
          type="submit"
          className="flex h-8 items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
        >
          Verify
        </button>
      </form>
      <p className="text-center text-xs text-muted-foreground">
        Didn&apos;t receive a code?{" "}
        <button type="button" className="underline underline-offset-4 hover:text-primary">
          Resend
        </button>
      </p>
    </div>
  )
}
