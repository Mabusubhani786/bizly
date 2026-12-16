import { useId, useLayoutEffect, useRef, useState } from "react"
import { cn } from "cn"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export function TruncatedText({ text, className }: { text: string; className?: string }) {
  const tooltipId = useId()
  const viewport = useRef<HTMLSpanElement>(null)
  const [truncated, setTruncated] = useState(false)

  useLayoutEffect(() => {
    const element = viewport.current
    if (!element) return

    const measure = () => setTruncated(element.scrollWidth > element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    document.fonts.addEventListener("loadingdone", measure)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener("loadingdone", measure)
    }
  }, [text])

  return <Tooltip disabled={!truncated}>
    <TooltipTrigger render={<span ref={viewport} tabIndex={truncated ? 0 : undefined}
      aria-describedby={truncated ? tooltipId : undefined} />}
      className={cn("block truncate focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring", className)}>
      {text}
    </TooltipTrigger>
    {truncated && <TooltipContent id={tooltipId} role="tooltip" align="start" className="whitespace-pre-wrap wrap-anywhere">{text}</TooltipContent>}
  </Tooltip>
}
