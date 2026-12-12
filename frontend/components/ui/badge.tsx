import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] [&>svg]:size-3 [&>svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-border bg-muted text-muted-foreground",
        destructive:
          "bg-muted border-[color-mix(in_oklab,var(--destructive)_60%,var(--border))] text-[color-mix(in_oklab,var(--destructive)_55%,var(--foreground))]",
        success:
          "bg-muted border-[color-mix(in_oklab,var(--success)_60%,var(--border))] text-[color-mix(in_oklab,var(--success)_55%,var(--foreground))]",
        warning:
          "bg-muted border-[color-mix(in_oklab,var(--warning)_60%,var(--border))] text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]",
        info:
          "bg-muted border-[color-mix(in_oklab,var(--info)_60%,var(--border))] text-[color-mix(in_oklab,var(--info)_55%,var(--foreground))]",
        outline: "border-border bg-card text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const DOT_TONES = {
  default: "bg-primary-foreground",
  secondary: "bg-muted-foreground",
  destructive: "bg-destructive",
  success: "bg-success",
  warning: "bg-warning",
  info: "bg-info",
  outline: "bg-muted-foreground",
} as const

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean
}

function Badge({ className, variant, dot = false, children, ...props }: BadgeProps) {
  const resolvedVariant = variant ?? "default"
  return (
    <span
      data-slot="badge"
      data-variant={resolvedVariant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", DOT_TONES[resolvedVariant])}
        />
      ) : null}
      {children}
    </span>
  )
}

export { Badge, badgeVariants }
