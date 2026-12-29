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
    <SheetContent showCloseButton={false} className={cn("hospitality-sheet workspace-sheet gap-0", className)}>
      <SheetHeader className="shrink-0 gap-1 border-b">
        <SheetTitle className="font-[family-name:var(--hospitality-display)] font-normal">{title}</SheetTitle>
        {description && <SheetDescription>{description}</SheetDescription>}
      </SheetHeader>
      <div aria-busy={busy} className="workspace-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      <SheetFooter className="max-h-[40dvh] shrink-0 flex-row flex-wrap justify-end overflow-y-auto border-t">
        {onCancel
          ? <Button variant="outline" disabled={busy} onClick={onCancel}>{closeLabel}</Button>
          : <SheetClose render={<Button variant="outline" disabled={busy} />}>{closeLabel}</SheetClose>}
        {actions}
      </SheetFooter>
    </SheetContent>
  )
}
