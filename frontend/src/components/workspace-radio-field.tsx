import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export function WorkspaceRadioField({ name, label, options, defaultValue }: {
  name: string
  label: string
  options: { value: string; label: string }[]
  defaultValue: string
}) {
  return <FieldSet>
    <FieldLegend>{label}</FieldLegend>
    <RadioGroup aria-label={label} name={name} defaultValue={defaultValue} className="flex flex-wrap gap-3">
      {options.map(option => <Field key={option.value} orientation="horizontal" className="w-auto">
        <RadioGroupItem id={`${name}-${option.value}`} aria-labelledby={`${name}-${option.value}-label`} value={option.value} />
        <FieldLabel id={`${name}-${option.value}-label`} htmlFor={`${name}-${option.value}`}>{option.label}</FieldLabel>
      </Field>)}
    </RadioGroup>
  </FieldSet>
}
