import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { BizlyIcon } from "@/components/bizly-icon"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

export function WorkspaceSearch({ label, query, placeholder, children, actions, onSearch, live = false }: {
  label: string
  query: string
  placeholder?: string
  live?: boolean
  children?: ReactNode
  actions?: ReactNode
  onSearch: (query: string, fields: FormData) => void
}) {
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [draft, setDraft] = useState<{ query: string; value: string; pending?: string }>({ query, value: query })
  if (draft.query !== query) setDraft({ query, value: draft.pending === query ? draft.value : query })
  useEffect(() => () => clearTimeout(timer.current), [])

  function submit(form: HTMLFormElement) {
    clearTimeout(timer.current)
    const fields = new FormData(form)
    const next = String(fields.get("q") ?? "").trim()
    setDraft(current => ({ ...current, pending: next }))
    onSearch(next, fields)
  }

  return (
    <form className="workspace-search" role="search" aria-label={label} onSubmit={event => {
      event.preventDefault()
      submit(event.currentTarget)
    }}>
      <FieldGroup className="flex flex-row flex-wrap items-end gap-2 [&>[data-slot=field]:not(:first-child)]:w-auto [&>[data-slot=field]:not(:first-child)]:flex-[1_1_6.75rem] sm:[&>[data-slot=field]:not(:first-child)]:max-w-36 max-sm:[&:has(>[data-slot=field]:nth-child(3))>[data-slot=field]:first-child]:basis-40">
        <Field className="w-auto min-w-0 flex-[2_1_6.5rem] sm:max-w-md">
          <FieldLabel htmlFor={inputId} className="sr-only">{label}</FieldLabel>
          <InputGroup className="search-control">
            <InputGroupInput ref={input} id={inputId} name="q" type="search" className="[&::-webkit-search-cancel-button]:hidden"
              value={draft.value} placeholder={placeholder ?? label}
              onChange={event => {
                const { form, value } = event.currentTarget
                setDraft(current => ({ ...current, value }))
                clearTimeout(timer.current)
                if (live && form && value.trim() !== query) timer.current = setTimeout(() => submit(form), 300)
              }} />
            <InputGroupAddon><BizlyIcon name="search" /></InputGroupAddon>
            {(draft.value || query) && <InputGroupAddon align="inline-end" className="py-0">
              <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={event => {
                const form = event.currentTarget.form
                clearTimeout(timer.current)
                setDraft({ query, value: "", pending: query && form ? "" : undefined })
                if (query && form) {
                  const fields = new FormData(form)
                  fields.set("q", "")
                  onSearch("", fields)
                }
                input.current?.focus()
              }}>
                <BizlyIcon name="close" />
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
