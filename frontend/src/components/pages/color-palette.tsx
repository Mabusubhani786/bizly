import { useState, type ReactNode } from "react"
import { Copy } from "lucide-react"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

const swatches = [
  ["matte-black", "Matte Black", "Text and desktop sidebar"],
  ["deep-emerald", "Deep Emerald", "Primary actions and active navigation"],
  ["refined-emerald", "Refined Emerald", "Highlights and charts"],
  ["soft-white", "Soft White", "Workspace background"],
  ["pure-white", "Pure White", "Forms, tables, sheets, and receipts"],
] as const

export function ColorPalette({ backLink, hideTitle }: { backLink?: ReactNode; hideTitle?: boolean }) {
  const [palette] = useState(() => {
    const tokens = getComputedStyle(document.documentElement)
    return swatches.map(([token, name, description]) => ({
      name, description, hex: tokens.getPropertyValue(`--color-${token}`).trim().toUpperCase(),
    }))
  })

  async function copyColor(hex: string) {
    try {
      await navigator.clipboard.writeText(hex)
      toast.add({ title: `Copied ${hex}.`, type: "success" })
    } catch {
      toast.add({ title: `Couldn’t copy ${hex}.`, description: "Select the hex code on the swatch to copy it.", type: "error" })
    }
  }

  const Title = hideTitle ? "h2" : "h1"
  return <section className="flex flex-col gap-4">
    {backLink}
    <Title className="text-2xl font-semibold tracking-tight">Bizly Emerald color palette</Title>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {palette.map(({ name, description, hex }) => <li key={name}>
        <Card className="gap-0 overflow-hidden py-0">
          <div aria-hidden className="h-28 border-b sm:h-36" style={{ backgroundColor: hex }} />
          <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div>
              <h3 className="font-semibold">{name}</h3>
              <p className="text-sm text-muted-foreground">{description}</p>
            </div>
            <Button variant="outline" size="sm" type="button" aria-label={`Copy ${name} ${hex}`} onClick={() => void copyColor(hex)}>
              <code>{hex}</code><Copy data-icon="inline-end" aria-hidden />
            </Button>
          </CardContent>
        </Card>
      </li>)}
    </ul>
  </section>
}
