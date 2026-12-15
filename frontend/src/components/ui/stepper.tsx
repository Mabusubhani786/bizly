import type { ReactNode } from "react"
import { Check, Minus } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"

export interface StepperStep {
  id: string
  label: ReactNode
  description?: ReactNode
  skipped?: boolean
}

export interface StepperProps {
  steps: readonly StepperStep[]
  /** Zero-based index. Pass steps.length to show the final summary state. */
  currentStep: number
  onStepClick?: (index: number) => void
  orientation?: "horizontal" | "vertical"
  "aria-label"?: string
  className?: string
}

export function Stepper({
  steps, currentStep, onStepClick, orientation = "horizontal", "aria-label": label = "Progress", className,
}: StepperProps) {
  return <ol aria-label={label} className={cn("grid gap-2", orientation === "horizontal" &&
    "grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]", className)}>
    {steps.map((step, index) => {
      const current = index === currentStep
      const passed = index < currentStep
      const status = current ? "current" : passed ? step.skipped ? "skipped" : "complete" : "upcoming"
      const content = <>
        <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-full border tabular-nums",
          current && "border-primary bg-primary text-primary-foreground", status === "complete" && "bg-muted text-foreground")}>
          {status === "complete" ? <Check className="size-4" /> : status === "skipped" ? <Minus className="size-4" /> : index + 1}
        </span>
        <span className="flex min-w-0 flex-col text-left">
          <span className={cn("break-words", current && "font-semibold")}>{step.label}</span>
          {step.description && <span className="text-xs text-muted-foreground">{step.description}</span>}
          <span className="sr-only">, step {index + 1} of {steps.length}, {
            { current: "Current step", complete: "Completed", skipped: "Skipped", upcoming: "Not started" }[status]
          }</span>
        </span>
      </>
      const itemClass = "flex h-auto min-h-11 w-full min-w-0 items-center justify-start gap-2 px-2 py-1.5 whitespace-normal text-sm"

      return <li key={step.id} aria-current={current ? "step" : undefined} data-status={status} className="min-w-0">
        {passed && onStepClick
          ? <Button type="button" variant="ghost" className={itemClass} onClick={() => onStepClick(index)}>{content}</Button>
          : <div className={cn(itemClass, status === "upcoming" && "text-muted-foreground")}>{content}</div>}
      </li>
    })}
  </ol>
}

export default Stepper
