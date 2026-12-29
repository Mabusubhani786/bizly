import type { SVGProps } from "react"

// Glyphs from UI_UX_Reference/bizly-ui/js/components.js and experience.js.
const glyphs = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  bag: <><path d="M5 8h14l2 13H3L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></>,
  box: <><path d="m12 3 9 5-9 5-9-5 9-5Z M3 8v10l9 4 9-4V8 M12 13v9"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5"/></>,
  chart: <><path d="M3 3v18h18 M7 16v-4 M12 16V6 M17 16V9"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9 M10 21h4"/></>,
  users: <><circle cx="9" cy="7" r="3"/><path d="M3 21v-4a6 6 0 0 1 12 0v4 M17 4a3 3 0 0 1 0 6 M17 13a5 5 0 0 1 4 5v3"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m12 2 2 3 4-1 2 4-2 3 3 3-2 4-4-1-3 3-4-2v-4l-4-2 1-4 4-1 1-4Z"/></>,
  menu: <><path d="M4 6h16 M4 12h16 M4 18h16"/></>,
  arrow: <><path d="M4 12h15 M13 6l6 6-6 6"/></>,
  chev: <><path d="m9 6 6 6-6 6"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2"/></>,
  close: <><path d="m6 6 12 12 M6 18 18 6"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/></>,
  wallet: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M21 10h-6v4h6"/></>,
  shield: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z M8 12l3 3 5-5"/></>,
  check: <><path d="m4 12 5 5L20 6"/></>,
  receipt: <><path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Z M8 8h8 M8 12h8 M8 16h4"/></>,
  refresh: <><path d="M20 5v6h-6 M4 19v-6h6 M5 9a8 8 0 0 1 14-3 M19 15a8 8 0 0 1-14 3"/></>,
  download: <><path d="M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5"/></>,
  logout: <><path d="M10 3H4v18h6 M9 12h12 M16 7l5 5-5 5"/></>,
  coffee: <><path d="M4 7h13v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6V7Z M17 8h2a3 3 0 0 1 0 6h-2 M3 22h17 M8 2v2 M13 2v2"/></>,
  trend: <><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></>,
  columns: <><rect x="3" y="12" width="4" height="9" rx="1"/><rect x="10" y="7" width="4" height="14" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/></>,
  pointer: <><path d="m5 3 14 10-7 1-3 7-4-18Z"/></>,
  list: <><path d="M9 5h12M9 12h12M9 19h12M3 5h.1M3 12h.1M3 19h.1"/></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
  globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/></>,
} as const

export type BizlyGlyph = keyof typeof glyphs

export function BizlyIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: BizlyGlyph }) {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true" {...props}>{glyphs[name]}</svg>
}
