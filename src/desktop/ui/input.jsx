import * as React from "react"
import { cn } from '@/lib/utils'

const Input = React.forwardRef(
  ({ className, type, onWheel, ...props }, ref) => {
    const handleWheel = type === 'number'
      ? (e) => { (e.target).blur(); onWheel?.(e); }
      : onWheel;
    return (
      <input
        type={type}
        onWheel={handleWheel}
        className={cn(
          "flex h-10 w-full rounded-[0.75rem] border border-input bg-card px-3 py-2 text-sm shadow-xs transition-all file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
