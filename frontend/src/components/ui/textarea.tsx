import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full border-3 bg-transparent px-3 py-2 text-base disabled:opacity-60 aria-invalid:border-l-[12px]",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
