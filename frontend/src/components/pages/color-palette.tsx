import { toast } from "@/components/ui/toast"
import { useState } from "react"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"

const families = [
  ["ink-black", "Ink Black"],
  ["dark-teal", "Dark Teal"],
  ["dark-cyan", "Dark Cyan"],
  ["pearl-aqua", "Pearl Aqua"],
  ["vanilla-custard", "Vanilla Custard"],
  ["golden-orange", "Golden Orange"],
  ["burnt-caramel", "Burnt Caramel"],
  ["rusty-spice", "Rusty Spice"],
  ["oxidized-iron", "Oxidized Iron"],
] as const

const shades = [100, 200, 300, 400, 500, 600, 700, 800, 900]

function readPalette() {
  const styles = getComputedStyle(document.documentElement)
  return families.map(([id, name]) => ({
    id,
    name,
    colors: shades.map(shade => ({
      shade,
      hex: styles.getPropertyValue(`--color-${id}-${shade}`).trim().toUpperCase(),
    })),
  }))
}

export function ColorPalette({ backLink, hideTitle }: { backLink?: ReactNode; hideTitle?: boolean }) {
  const [palette] = useState(readPalette)

  async function copyColor(family: string, shade: number, hex: string) {
    try {
      await navigator.clipboard.writeText(hex)
      toast.add({ title: `Copied ${family} ${shade} (${hex}).`, type: "success" })
    } catch {
      toast.add({ title: `Couldn’t copy ${hex}.`, description: "You can select the hex code on the swatch.", type: "error" })
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-2">
        {backLink}
        {!hideTitle && <h1 className="text-2xl">Bizly color palette</h1>}
        <p className="text-sm text-muted-foreground">Select a swatch to copy its hex code. Shade 500 is the default for each family.</p>
      </header>

      {palette.map(({ id, name, colors }) => (
        <section key={id} aria-labelledby={id} className="space-y-3">
          <h2 id={id} className="text-lg">{name}</h2>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
            {colors.map(({ shade, hex }) => (
              <li key={shade}>
                <Button variant="outline" type="button" aria-label={`Copy ${name} ${shade} ${hex}`}
                  className="h-auto w-full flex-col items-stretch gap-0 overflow-hidden p-0 text-left"
                  onClick={() => void copyColor(name, shade, hex)}>
                  <span aria-hidden className="block h-12 border-b" style={{ backgroundColor: hex }} />
                  <span className="block px-2 py-2">
                    <span className="block text-xs font-medium">{shade}{shade === 500 ? " · Default" : ""}</span>
                    <code className="block text-xs text-muted-foreground">{hex}</code>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
