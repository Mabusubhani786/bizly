import { useRef, useState, type ReactNode } from "react"
import { LogOut } from "lucide-react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

export function LogoutConfirmation({ children, onLogout, name, email, expiresAt, timeZone }: {
  children: ReactNode
  onLogout: () => Promise<void>
  name: string
  email?: string | null
  expiresAt?: number
  timeZone?: string
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const expiry = expiresAt && new Date(expiresAt)

  async function confirm() {
    if (pending) return
    setPending(true)
    try {
      await onLogout()
      setOpen(false)
    } catch {
      toast.add({ type: "error", title: "Could not log out. Please try again." })
    } finally {
      setPending(false)
    }
  }

  return <AlertDialog open={open} onOpenChange={next => { if (!pending) setOpen(next) }}>
    {children}
    <AlertDialogContent size="sm" initialFocus={cancel}
      className="w-[calc(100%_-_2rem)] gap-0 overflow-hidden rounded-card border p-0 shadow-xl ring-0 data-[size=sm]:max-w-[424px]">
      <div className="grid gap-3 bg-linear-to-b from-muted/45 to-popover p-4">
        <AlertDialogHeader className="flex items-center gap-2.5 text-left">
          <span className="grid size-8 shrink-0 place-items-center rounded-md border border-destructive/25 bg-destructive/10 text-destructive dark:text-foreground">
            <LogOut className="size-4" aria-hidden />
          </span>
          <AlertDialogTitle className="font-bold">Log out?</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogDescription>You’ll need to sign in again to access your workspace.</AlertDialogDescription>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/55 px-2.5 py-2">
          <div className="flex min-w-0 flex-1 basis-44 items-center gap-2">
            <Avatar size="sm" aria-hidden>
              <AvatarFallback className="bg-primary font-bold text-primary-foreground">{name.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="grid min-w-0">
              <p className="truncate font-semibold" title={name}>{name}</p>
              {email && <p className="truncate text-xs text-muted-foreground" title={email}>{email}</p>}
            </div>
          </div>
          {expiry && <Badge variant="outline" className="bg-popover tabular-nums">
            <span aria-hidden className="size-1.5 rounded-full bg-[var(--atelier-metal)]" />
            <span>Expires <time dateTime={expiry.toISOString()}>
              {new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone }).format(expiry)}
            </time></span>
          </Badge>}
        </div>
      </div>
      <AlertDialogFooter className="m-0 rounded-none px-4 py-3">
        <AlertDialogCancel ref={cancel} disabled={pending}>Cancel</AlertDialogCancel>
        <AlertDialogAction size="sm" className="border-destructive bg-destructive text-white hover:bg-destructive/90"
          disabled={pending} onClick={() => void confirm()}>
          {pending ? <Spinner data-icon="inline-start" aria-hidden /> : <LogOut data-icon="inline-start" aria-hidden />}
          {pending ? "Logging out…" : "Log out"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}
