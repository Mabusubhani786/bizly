import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export function WorkspaceRadioField({ name, label, options, defaultValue, value, onValueChange }: {
  name: string
  label: string
  options: { value: string; label: string }[]
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
}) {
  return <FieldSet>
    <FieldLegend>{label}</FieldLegend>
    <RadioGroup aria-label={label} name={name} defaultValue={defaultValue} value={value}
      onValueChange={next => onValueChange?.(String(next))} className="flex flex-wrap gap-2">
      {options.map(option => <Field key={option.value} orientation="horizontal" className="w-auto flex-1">
        <FieldLabel id={`${name}-${option.value}-label`} htmlFor={`${name}-${option.value}`}
          className="flex min-h-9 sm:min-h-7 w-full items-center justify-center gap-2 rounded-control border bg-card px-3 has-data-checked:border-primary has-data-checked:bg-secondary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring">
          <RadioGroupItem id={`${name}-${option.value}`} aria-labelledby={`${name}-${option.value}-label`} value={option.value} />
          {option.label}
        </FieldLabel>
      </Field>)}
    </RadioGroup>
  </FieldSet>
}
