import { cn } from "cn"
import {
  Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList,
} from "@/components/ui/combobox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export type SelectOption = { value: string; label: string; disabled?: boolean }

type WorkspacePickerProps = {
  id: string
  ariaLabel?: string
  className?: string
  name?: string
  options: SelectOption[]
  placeholder: string
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  required?: boolean
}

export function WorkspaceSelect({ id, ariaLabel, className, name, options, placeholder, defaultValue, value,
  onValueChange, disabled, required }: WorkspacePickerProps) {
  const selected = (key?: string) => options.find(option => option.value === key)?.value ?? null
  return <Select items={options} name={name} required={required} disabled={disabled}
    defaultValue={selected(defaultValue)} {...(value === undefined ? {} : { value: selected(value) })}
    onValueChange={option => onValueChange?.(option ?? "")}>
    <SelectTrigger id={id} aria-label={ariaLabel} className={cn("w-full min-w-0", className)}>
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent>
      {options.map(option => <SelectItem key={option.value} value={option.value} disabled={option.disabled}>{option.label}</SelectItem>)}
    </SelectContent>
  </Select>
}

export function WorkspaceCombobox({ id, ariaLabel, className, name, options, placeholder, defaultValue, value,
  onValueChange, disabled, required }: WorkspacePickerProps) {
  const selected = (id?: string) => options.find(option => option.value === id) ?? null
  return <Combobox items={options} name={name} required={required} disabled={disabled} openOnInputClick
    defaultValue={selected(defaultValue)} {...(value === undefined ? {} : { value: selected(value) })}
    onValueChange={option => onValueChange?.(option?.value ?? "")}
    itemToStringLabel={option => option.label} itemToStringValue={option => option.value}
    isItemEqualToValue={(option, current) => option.value === current.value}>
    <ComboboxInput id={id} aria-label={ariaLabel} placeholder={placeholder} disabled={disabled} autoComplete="off"
      className={cn("workspace-combobox w-full", className)} />
    <ComboboxContent>
      <ComboboxEmpty>No matching options.</ComboboxEmpty>
      <ComboboxList>{(option: SelectOption) =>
        <ComboboxItem key={option.value} value={option} disabled={option.disabled}>{option.label}</ComboboxItem>}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
}
