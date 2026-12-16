import { cn } from "cn"
import {
  Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList,
} from "@/components/ui/combobox"

export type SelectOption = { value: string; label: string; disabled?: boolean }

export function WorkspaceCombobox({ id, ariaLabel, className, name, options, placeholder = "Choose an option", defaultValue, value,
  onValueChange, disabled, required, size = "default" }: {
  id: string
  ariaLabel?: string
  className?: string
  name?: string
  options: SelectOption[]
  placeholder?: string
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  required?: boolean
  size?: "sm" | "default"
}) {
  const selected = (id?: string) => options.find(option => option.value === id) ?? null
  return <Combobox items={options} name={name} required={required} disabled={disabled} openOnInputClick
    defaultValue={selected(defaultValue)} {...(value === undefined ? {} : { value: selected(value) })}
    onValueChange={option => onValueChange?.(option?.value ?? "")}
    itemToStringLabel={option => option.label} itemToStringValue={option => option.value}
    isItemEqualToValue={(option, current) => option.value === current.value}>
    <ComboboxInput id={id} aria-label={ariaLabel} placeholder={placeholder} disabled={disabled} autoComplete="off"
      className={cn("w-full rounded-control", size === "sm" ? "h-7" : "max-sm:h-11 max-sm:[&_[role=combobox]]:h-11", className)} />
    <ComboboxContent>
      <ComboboxEmpty>No matching options.</ComboboxEmpty>
      <ComboboxList>{(option: SelectOption) =>
        <ComboboxItem key={option.value} value={option} disabled={option.disabled}>{option.label}</ComboboxItem>}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
}
