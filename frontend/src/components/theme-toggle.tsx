import { BizlyIcon } from "@/components/bizly-icon"
import { ThemeChoices } from "@/components/pages/color-palette"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

export function ThemeToggle() {
  return <Dialog>
    <DialogTrigger render={<Button variant="outline" size="icon-sm" className="workspace-header-icon" aria-label="Appearance" />}>
      <BizlyIcon name="sun" />
    </DialogTrigger>
    <DialogContent className="hospitality-sheet workspace-appearance">
      <DialogHeader>
        <DialogTitle>Appearance</DialogTitle>
        <DialogDescription className="sr-only">Choose a color theme for Bizly.</DialogDescription>
      </DialogHeader>
      <ThemeChoices />
    </DialogContent>
  </Dialog>
}
