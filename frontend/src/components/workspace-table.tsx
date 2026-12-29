import type { Key, ReactNode } from "react"
import { cn } from "cn"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export type WorkspaceColumn<Row> = {
  key: string
  label: ReactNode
  cell: (row: Row) => ReactNode
  className?: string
}

export function WorkspaceTable<Row>({
  label, columns, rows, rowKey, refreshing = false, emptyMessage = "No records found.", error, onRetry, toolbar,
}: {
  label: string
  columns: readonly WorkspaceColumn<Row>[]
  rows?: readonly Row[]
  rowKey: (row: Row, index: number) => Key
  refreshing?: boolean
  emptyMessage?: string
  error?: string
  onRetry?: () => void
  toolbar?: ReactNode
}) {
  const toolbarContent = toolbar && <div className="records-toolbar">{toolbar}</div>
  if (error) return <div className="flex flex-col gap-3">
    {toolbarContent}
    <Alert variant="destructive">
      <AlertDescription className="flex flex-wrap items-center gap-x-2">
        {error}
        {onRetry && <Button type="button" variant="link" onClick={onRetry}>Retry</Button>}
      </AlertDescription>
    </Alert>
  </div>

  const loading = !rows || refreshing
  const tableColumns = columns.map(column => ({
    ...column,
    spacing: cn("px-2.5 sm:px-3", column.key === "actions" && "w-px whitespace-nowrap", column.className),
  }))

  return (
    <div className="hospitality-records min-w-0 overflow-hidden rounded-xl border bg-card text-card-foreground">
      {toolbarContent}
      {loading && <span role="status" className="sr-only">Loading {label.toLowerCase()}…</span>}
      <div aria-busy={loading}>
        <Table aria-label={label} className="tabular-nums">
          <TableHeader className="bg-muted">
            <TableRow>{tableColumns.map(column => (
              <TableHead key={column.key} scope="col" className={cn("h-10", column.spacing)}>{column.label}</TableHead>
            ))}</TableRow>
          </TableHeader>
          <TableBody>
            {rows ? rows.map((row, index) => (
              <TableRow key={rowKey(row, index)}>{tableColumns.map(column => (
                <TableCell key={column.key} className={cn("h-11 whitespace-normal wrap-anywhere", column.spacing)}>{column.cell(row)}</TableCell>
              ))}</TableRow>
            )) : Array.from({ length: 5 }, (_, index) => (
              <TableRow key={index} aria-hidden>{tableColumns.map(column => (
                <TableCell key={column.key} className={cn("h-9", column.spacing)}>
                  <Skeleton className="inline-block h-3 w-full max-w-14 align-middle" />
                </TableCell>
              ))}</TableRow>
            ))}
          </TableBody>
        </Table>
        {rows?.length === 0 && <Empty><EmptyHeader><EmptyDescription>{emptyMessage}</EmptyDescription></EmptyHeader></Empty>}
      </div>
    </div>
  )
}
