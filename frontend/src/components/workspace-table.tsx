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
  label, columns, rows, rowKey, refreshing = false, emptyMessage = "No records found.", error, onRetry,
}: {
  label: string
  columns: readonly WorkspaceColumn<Row>[]
  rows?: readonly Row[]
  rowKey: (row: Row, index: number) => Key
  refreshing?: boolean
  emptyMessage?: string
  error?: string
  onRetry?: () => void
}) {
  if (error) return (
    <Alert variant="destructive">
      <AlertDescription className="flex flex-wrap items-center gap-x-2">
        {error}
        {onRetry && <Button type="button" variant="link" onClick={onRetry}>Retry</Button>}
      </AlertDescription>
    </Alert>
  )

  const loading = !rows || refreshing

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border bg-card text-card-foreground">
      {loading && <span role="status" className="sr-only">Loading {label.toLowerCase()}…</span>}
      <div aria-busy={loading}>
        <Table aria-label={label} className="tabular-nums">
          <TableHeader className="bg-muted/65">
            <TableRow>{columns.map(column => (
              <TableHead key={column.key} scope="col" className={cn("h-10 px-3 sm:px-4", column.className)}>{column.label}</TableHead>
            ))}</TableRow>
          </TableHeader>
          <TableBody>
            {rows ? rows.map((row, index) => (
              <TableRow key={rowKey(row, index)}>{columns.map(column => (
                <TableCell key={column.key} className={cn("h-11 px-3 sm:px-4", column.className)}>{column.cell(row)}</TableCell>
              ))}</TableRow>
            )) : Array.from({ length: 5 }, (_, index) => (
              <TableRow key={index} aria-hidden>{columns.map(column => (
                <TableCell key={column.key} className={cn("h-11 px-3 sm:px-4", column.className)}>
                  <Skeleton className="h-3 w-14 motion-reduce:animate-none" />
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
