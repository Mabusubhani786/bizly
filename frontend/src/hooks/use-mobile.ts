import * as React from "react"

const mobileQuery = "(max-width: 820px)"

function subscribe(callback: () => void) {
  const media = window.matchMedia(mobileQuery)
  media.addEventListener("change", callback)
  return () => media.removeEventListener("change", callback)
}

export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, () => window.matchMedia(mobileQuery).matches, () => false)
}
