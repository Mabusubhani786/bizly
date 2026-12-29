import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cn } from "cn"
import { buttonVariants, type ButtonVariants } from "./buttonVariants"

function Button({
  className,
  variant = "default",
  size = "sm",
  ...props
}: ButtonPrimitive.Props & ButtonVariants) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-size={size}
      data-variant={variant}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
