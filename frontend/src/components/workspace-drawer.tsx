import type { ReactNode } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"

export function WorkspaceDrawerRoot({ open, busy, onClose, children }: {
  open: boolean
  busy: boolean
  onClose: () => void
  children: ReactNode
}) {
  return <Drawer swipeDirection="right" open={open} onOpenChange={next => {
    if (!next && !busy) onClose()
  }}>{children}</Drawer>
}

type WorkspaceDrawerProps = {
  title: string
  description: string
  children: ReactNode
  actions?: ReactNode
  closeLabel?: string
  busy?: boolean
  className?: string
}

export function WorkspaceDrawer({
  title, description, children, actions, closeLabel = "Close", busy = false, className,
}: WorkspaceDrawerProps) {
  return (
    <DrawerContent className={cn("w-full sm:max-w-xl", className)}>
      <DrawerHeader className="gap-1 border-b px-4 pb-4 sm:px-6">
        <DrawerTitle>{title}</DrawerTitle>
        <DrawerDescription>{description}</DrawerDescription>
      </DrawerHeader>
      <div aria-busy={busy} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:px-6">{children}</div>
      <DrawerFooter className="flex-row flex-wrap justify-end border-t px-4 pt-4 sm:px-6 [&_[data-slot=button]]:min-h-11 sm:[&_[data-slot=button]]:min-h-0">
        <DrawerClose render={<Button variant="outline" disabled={busy} className="min-h-11 sm:min-h-0" />}>{closeLabel}</DrawerClose>
        {actions}
      </DrawerFooter>
    </DrawerContent>
  )
}
