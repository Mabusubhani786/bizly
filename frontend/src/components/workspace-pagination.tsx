import { useLocation } from "@tanstack/react-router"
import type { PageInfo } from "@/lib/api"
import {
  Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious,
} from "@/components/ui/pagination"

export function WorkspacePagination({ pagination, onPageChange, pageParameter = "page" }: {
  pagination?: PageInfo
  onPageChange: (page: number) => void
  pageParameter?: string
}) {
  const location = useLocation()
  if (!pagination) return null
  const { current_page: current, total_page_count: total, total_record_count: records } = pagination
  if (total <= 1 && current <= 1) return null

  const pages = [...new Set([1, current - 1, current, current + 1, total].filter(page => page >= 1 && page <= total))]
    .sort((left, right) => left - right)

  function link(page: number) {
    const search = new URLSearchParams(location.searchStr)
    search.set(pageParameter, String(page))
    return {
      href: `${location.pathname}?${search}`,
      onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        if (page !== current) onPageChange(page)
      },
    }
  }

  return (
    <Pagination className="flex-wrap justify-between gap-2">
      <span className="text-sm text-muted-foreground" aria-live="polite">
        {records ? `${Math.min(current, total)} of ${total} pages · ${records} records` : "No records"}
      </span>
      <PaginationContent className="flex-wrap">
        {current > 1 && <PaginationItem><PaginationPrevious {...link(Math.max(1, Math.min(total, current - 1)))} /></PaginationItem>}
        {pages.map((page, index) => <PaginationItem key={page} className="flex items-center">
          {index > 0 && page > pages[index - 1] + 1 && <PaginationEllipsis />}
          <PaginationLink size="sm" aria-label={`Page ${page}`} isActive={page === current} {...link(page)}>{page}</PaginationLink>
        </PaginationItem>)}
        {current < total && <PaginationItem><PaginationNext {...link(current + 1)} /></PaginationItem>}
      </PaginationContent>
    </Pagination>
  )
}
