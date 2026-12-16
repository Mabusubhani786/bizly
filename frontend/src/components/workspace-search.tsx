import { useId, useRef, useState, type ReactNode } from "react"
import { Search, X } from "lucide-react"
import { cn } from "cn"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

export function WorkspaceSearch({ label, query, placeholder, children, actions, onSearch }: {
  label: string
  query: string
  placeholder?: string
  children?: ReactNode
  actions?: ReactNode
  onSearch: (query: string, fields: FormData) => void
}) {
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState({ query, value: query })
  if (draft.query !== query) setDraft({ query, value: query })

  return (
    <form role="search" aria-label={label} className="rounded-lg border bg-card p-2 sm:p-3" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      onSearch(String(fields.get("q") ?? "").trim(), fields)
    }}>
      <FieldGroup className={cn("flex flex-row flex-wrap items-end gap-2.5",
        "[&_[data-slot=native-select]]:min-h-11 [&_[data-slot=native-select]]:rounded-control sm:[&_[data-slot=native-select]]:min-h-9",
        children && "[&>[data-slot=field]:not(:first-child)]:w-auto [&>[data-slot=field]:not(:first-child)]:flex-[0_1_9rem]")}>
        <Field className={cn("min-w-40 sm:max-w-md", children ? "flex-[1_1_100%] sm:flex-[1_1_13rem]" : "flex-[1_1_11rem]")}>
          <FieldLabel htmlFor={inputId} className="sr-only">{label}</FieldLabel>
          <InputGroup className="h-11 rounded-control border-border bg-background sm:h-9">
            <InputGroupInput ref={input} id={inputId} name="q" type="search" className="h-full min-w-0 text-base placeholder:text-muted-foreground sm:text-sm [&::-webkit-search-cancel-button]:hidden"
              value={draft.value} placeholder={placeholder ?? label}
              onChange={event => setDraft({ query, value: event.currentTarget.value })} />
            <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
            <InputGroupAddon align="inline-end" className="gap-1 py-0">
              {(draft.value || query) && <InputGroupButton size="icon-sm" className="size-11 sm:size-8" aria-label="Clear search"
                onClick={event => {
                  const form = event.currentTarget.form
                  setDraft({ query, value: "" })
                  if (query && form) {
                    const fields = new FormData(form)
                    fields.set("q", "")
                    onSearch("", fields)
                  }
                  input.current?.focus()
                }}>
                <X aria-hidden />
              </InputGroupButton>}
              <InputGroupButton type="submit" size="sm" variant="secondary" className="h-11 border-l border-border sm:h-7">
                Search
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field>
        {children}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </FieldGroup>
    </form>
  )
}
