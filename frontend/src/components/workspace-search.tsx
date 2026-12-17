import { useId, useRef, useState, type ReactNode } from "react"
import { Search, X } from "lucide-react"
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
      <FieldGroup className="flex flex-row flex-wrap items-end gap-2 [&>[data-slot=field]:not(:first-child)]:w-auto [&>[data-slot=field]:not(:first-child)]:flex-[1_1_6.75rem] sm:[&>[data-slot=field]:not(:first-child)]:max-w-36 max-sm:[&:has(>[data-slot=field]:nth-child(3))>[data-slot=field]:first-child]:basis-40">
        <Field className="w-auto min-w-0 flex-[2_1_6.5rem] sm:max-w-md">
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
        {children}
        <Button type="submit" size="sm" variant="outline">Search</Button>
        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </FieldGroup>
    </form>
  )
}
