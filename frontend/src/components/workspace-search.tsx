import { useId, useRef, useState, type ReactNode } from "react"
import { Search, X } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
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
    <form role="search" aria-label={label} onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      onSearch(String(fields.get("q") ?? "").trim(), fields)
    }}>
      <FieldGroup className="flex flex-row flex-wrap items-end gap-2 [&>[data-slot=field]]:min-w-0 [&>[data-slot=field]]:flex-[1_1_8rem] sm:[&>[data-slot=field]]:max-w-36">
        <div className={cn("flex min-w-0 items-center gap-2 sm:max-w-md",
          children ? "flex-[1_1_100%] sm:flex-[1_1_15rem]" : "flex-[1_1_12rem]")}>
          <Field className="min-w-0 flex-1">
            <FieldLabel htmlFor={inputId} className="sr-only">{label}</FieldLabel>
            <InputGroup className="bg-background">
              <InputGroupInput ref={input} id={inputId} name="q" type="search" className="[&::-webkit-search-cancel-button]:hidden"
                value={draft.value} placeholder={placeholder ?? label}
                onChange={event => setDraft({ query, value: event.currentTarget.value })} />
              <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
              {(draft.value || query) && <InputGroupAddon align="inline-end" className="py-0">
                <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={event => {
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
                </InputGroupButton>
              </InputGroupAddon>}
            </InputGroup>
          </Field>
          <Button type="submit" size="sm" variant="outline">Search</Button>
        </div>
        {children}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </FieldGroup>
    </form>
  )
}
