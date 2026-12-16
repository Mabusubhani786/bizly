import { useState } from "react"
import { CalendarDays } from "lucide-react"
import { format } from "date-fns"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export function WorkspaceDateTime({ name, label, calendarLabel }: { name: string; label: string; calendarLabel: string }) {
  const [value, setValue] = useState("")
  const [open, setOpen] = useState(false)
  const selected = value ? new Date(value) : undefined

  return <Field>
    <FieldLabel htmlFor={name}>{label}</FieldLabel>
    <div className="flex items-center gap-2">
      <Input name={name} id={name} type="datetime-local" value={value}
        onChange={event => setValue(event.currentTarget.value)} required />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button size="default" variant="outline" type="button" aria-label={calendarLabel} />}>
          <CalendarDays aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-0">
          <Calendar mode="single" selected={selected} defaultMonth={selected} onSelect={day => {
            if (!day) return
            setValue(`${format(day, "yyyy-MM-dd")}T${value.split("T")[1] || "00:00"}`)
            setOpen(false)
          }} />
        </PopoverContent>
      </Popover>
    </div>
  </Field>
}
