import type { ReactNode } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import {
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Separator } from "@/components/ui/separator"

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
      <DrawerHeader className="gap-1 pb-4">
        <DrawerTitle>{title}</DrawerTitle>
        <DrawerDescription>{description}</DrawerDescription>
      </DrawerHeader>
      <Separator />
      <div aria-busy={busy} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
      <Separator />
      <DrawerFooter className="flex-row justify-end pt-4">
        <DrawerClose render={<Button variant="outline" disabled={busy} className="min-h-11 sm:min-h-0" />}>{closeLabel}</DrawerClose>
        {actions}
      </DrawerFooter>
    </DrawerContent>
  )
}
