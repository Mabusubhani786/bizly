import { useState } from "react"
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"

export const Route = createFileRoute("/__authLayout/sign-in")({
  component: RouteComponent,
})

function RouteComponent() {
  const [code, setCode] = useState("")
  const [pending, setPending] = useState(false)
  const navigate = useNavigate()

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const customerCode = code.trim().toLowerCase()
    if (!customerCode) return
    setPending(true)
    try {
      await navigate({ to: "/$customer_code/sign-in", params: { customer_code: customerCode } })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-lg font-semibold tracking-tight">Vendor sign-in</h1>
        <p className="text-sm text-muted-foreground">Verify your customer code to continue.</p>
      </div>
      <form onSubmit={onSubmit}>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="customer-code">Customer code</FieldLabel>
            <Input
              id="customer-code"
              name="customer_code"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
              disabled={pending}
            />
          </Field>
          <Button type="submit" disabled={pending || !code.trim()}>
            {pending ? "Verifying…" : "Verify customer code"}
          </Button>
        </FieldGroup>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link to="/sign-up" className="underline underline-offset-4 hover:text-foreground">
          Sign up
        </Link>
      </p>
    </div>
  )
}
