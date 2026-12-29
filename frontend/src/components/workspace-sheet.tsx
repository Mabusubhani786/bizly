import type { ReactNode } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { BizlyIcon } from "@/components/bizly-icon"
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
      <SheetHeader className="gap-1 border-b px-4 pb-4 sm:px-6">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <SheetTitle className="font-[family-name:var(--hospitality-display)] text-2xl font-normal">{title}</SheetTitle>
          <SheetClose render={<Button variant="outline" disabled={busy} aria-label={actions || onCancel ? "Close panel" : closeLabel} />}>
            <BizlyIcon name="close" data-icon="inline-start" />Close
          </SheetClose>
        </div>
        {description && <SheetDescription>{description}</SheetDescription>}
      </SheetHeader>
      <div aria-busy={busy} className="workspace-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      {(actions || onCancel) && <SheetFooter className="flex-row flex-wrap justify-end border-t px-3 pt-3 sm:px-4">
        {onCancel
          ? <Button variant="outline" disabled={busy} onClick={onCancel}>{closeLabel}</Button>
          : <SheetClose render={<Button variant="outline" disabled={busy} />}>{closeLabel}</SheetClose>}
        {actions}
      </SheetFooter>}
    </SheetContent>
  )
}
