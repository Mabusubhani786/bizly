import type { ReactNode } from "react"
import { useTheme } from "@/components/theme-provider"
import { hospitalityPalettes } from "@/lib/hospitality-palettes"
import { Button } from "@/components/ui/button"

export function ColorPalette({ backLink, hideTitle }: { backLink?: ReactNode; hideTitle?: boolean }) {
  const Title = hideTitle ? "h2" : "h1"
  return <section className="flex flex-col gap-4">
    {backLink}
    <div className="workspace-page-heading">
      <Title className="hospitality-heading">Appearance</Title>
      <p className="mt-2 text-muted-foreground">Choose from 16 coordinated light and dark themes.</p>
    </div>
    <div className="workspace-panel border bg-card"><ThemeChoices /></div>
  </section>
}

export function ThemeChoices() {
  const { theme, palette, setTheme, setPalette } = useTheme()
  const active = theme === "system" ? undefined
    : hospitalityPalettes.find(item => item[0] === palette && item[2] === theme)?.[0]
      ?? (theme === "dark" ? "noir" : "emerald")

  return <div>
    <div className="mb-4 flex flex-wrap gap-2">
      <Button variant="outline" aria-pressed={theme === "system"} onClick={() => setTheme("system")}>Use system appearance</Button>
      <Button variant="outline" onClick={() => setPalette("emerald")}>Reset default</Button>
    </div>
    {(["light", "dark"] as const).map(mode => <section key={mode}>
      <h3 className="workspace-panel-title capitalize">{mode} collection</h3>
      <ul className="theme-grid">
        {hospitalityPalettes.filter(item => item[2] === mode).map(([id, label, , canvas, surface, subtle, accent]) =>
          <li key={id}>
            <Button type="button" variant="outline" className="theme-tile" aria-pressed={active === id} onClick={() => setPalette(id)}>
              <span aria-hidden className="theme-preview" style={{ backgroundColor: canvas }}>
                <i style={{ backgroundColor: accent }} />
                <b>{[subtle, surface, accent].map((color, index) => <em key={index} style={{ backgroundColor: color }} />)}</b>
              </span>
              <strong>{label}</strong>
              <small>{canvas} · {accent}</small>
            </Button>
          </li>)}
      </ul>
    </section>)}
  </div>
}
