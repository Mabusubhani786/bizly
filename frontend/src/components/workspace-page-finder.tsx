import { useEffect, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { BizlyIcon } from "@/components/bizly-icon"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { canOpenPage, parentPages, vendorNavigation, vendorPages, workspaceIcon, type WorkspaceAccount } from "@/config/menu"

export function WorkspacePageFinder({ account }: { account: WorkspaceAccount }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const platform = account.role_code === "SUPER_ADMIN"
  const groups = platform
    ? [{ label: "Platform", pages: parentPages.filter(page => canOpenPage(account, page)) }]
    : [
        ...vendorNavigation(account).map(item => "children" in item
          ? { label: item.label, pages: item.children }
          : { label: "Workspace", pages: [item] }),
        { label: "Workspace", pages: vendorPages.filter(page => page.id === "about" && canOpenPage(account, page)).concat(
          { id: "offline", label: "Offline sales", path: "/offline-device", icon: "cash", roles: [account.role_code] },
        ) },
        ...(account.role_code === "VENDOR_OWNER" ? [{
          label: "Settings",
          pages: [{ id: "color-palette", label: "Color palette", path: "/settings/color-palette", icon: "settings", roles: [account.role_code] }],
        }] : []),
      ]

  const byGroup = new Map<string, (typeof parentPages)[number][]>()
  for (const { label, pages } of groups) {
    const current = byGroup.get(label) ?? []
    current.push(...pages)
    if (current.length) byGroup.set(label, current)
  }

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (!event.defaultPrevented && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen(value => !value)
      }
    }
    document.addEventListener("keydown", handle)
    return () => document.removeEventListener("keydown", handle)
  }, [])

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger render={<Button variant="outline" className="command-trigger" aria-label="Find a page" />}>
      <BizlyIcon name="search" data-icon="inline-start" /><span className="command-caption">Find a page…</span><kbd>Ctrl K</kbd>
    </DialogTrigger>
    <DialogContent className="hospitality-sheet workspace-command">
      <DialogHeader>
        <DialogTitle>Find a page</DialogTitle>
        <DialogDescription>Search the pages available to your account.</DialogDescription>
      </DialogHeader>
      <Command label="Search pages">
        <CommandInput placeholder="Search pages…" />
        <CommandList>
          <CommandEmpty>No accessible pages match your search.</CommandEmpty>
          {Array.from(byGroup, ([label, pages]) => <CommandGroup key={label} heading={label}>
            {pages.map(page => {
              return <CommandItem key={page.path} value={page.path} keywords={[page.label, label]} onSelect={() => {
                setOpen(false)
                void navigate({ to: page.path })
              }}>
                <BizlyIcon name={workspaceIcon(page)} />{page.label}<CommandShortcut><BizlyIcon name="chev" /></CommandShortcut>
              </CommandItem>
            })}
          </CommandGroup>)}
        </CommandList>
      </Command>
    </DialogContent>
  </Dialog>
}
