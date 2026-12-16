import type { ReactNode } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

export function WorkspaceSheetRoot({ open, busy, onClose, children }: {
  open: boolean
  busy: boolean
  onClose: () => void
  children: ReactNode
}) {
  return <Sheet open={open} onOpenChange={next => {
    if (!next && !busy) onClose()
  }}>{children}</Sheet>
}

type WorkspaceSheetProps = {
  title: string
  description?: ReactNode
  children: ReactNode
  actions?: ReactNode
  closeLabel?: string
  onCancel?: () => void
  busy?: boolean
  className?: string
}

export function WorkspaceSheet({
  title, description, children, actions, closeLabel = actions ? "Cancel" : "Close", onCancel, busy = false, className,
}: WorkspaceSheetProps) {
  return (
    <SheetContent showCloseButton={false} className={cn("gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl", className)}>
      <SheetHeader className="gap-1 border-b px-4 pb-4 sm:px-6">
        <SheetTitle>{title}</SheetTitle>
        {description && <SheetDescription>{description}</SheetDescription>}
      </SheetHeader>
      <div aria-busy={busy} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:px-6">{children}</div>
      <SheetFooter className="flex-row flex-wrap justify-end border-t px-3 pt-3 sm:px-4">
        {onCancel
          ? <Button variant="outline" disabled={busy} onClick={onCancel}>{closeLabel}</Button>
          : <SheetClose render={<Button variant="outline" disabled={busy} />}>{closeLabel}</SheetClose>}
        {actions}
      </SheetFooter>
    </SheetContent>
  )
}
