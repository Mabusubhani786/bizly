import { createFileRoute, useRouter } from "@tanstack/react-router"
import { SignInForm } from "@/components/auth/sign-in-form"
import { Button } from "@/components/ui/button"
import { readPlatformAccount, signInPlatform, signOutPlatform } from "@/lib/api"

export const Route = createFileRoute("/__authLayout/platform")({
  loader: readPlatformAccount,
  component: RouteComponent,
})

function RouteComponent() {
  const account = Route.useLoaderData()
  const router = useRouter()

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-center text-lg font-semibold tracking-tight">
        {account ? "Platform account" : "Platform admin sign-in"}
      </h1>
      {account ? (
        <div className="flex flex-col gap-4">
          <p className="text-center text-sm">{account.user_name} · {account.email}</p>
          <Button type="button" onClick={() => {
            signOutPlatform()
            void router.invalidate()
          }}>
            Sign out
          </Button>
        </div>
      ) : (
        <SignInForm authenticate={async (identifier, password) => {
          await signInPlatform(identifier, password)
          await router.invalidate()
        }} />
      )}
    </div>
  )
}
