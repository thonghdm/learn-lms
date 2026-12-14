import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { Spinner } from "./spinner";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:not-disabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover disabled:hover:bg-primary",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-[color-mix(in_oklab,var(--destructive)_92%,black)] dark:hover:bg-[color-mix(in_oklab,var(--destructive)_92%,white)] disabled:hover:bg-destructive focus-visible:outline-destructive",
        outline:
          "border bg-card text-foreground hover:bg-button-hover disabled:hover:bg-card",
        secondary:
          "bg-button-secondary text-secondary-foreground hover:bg-button-hover hover:text-foreground disabled:hover:bg-secondary disabled:hover:text-secondary-foreground",
        ghost:
          "hover:bg-button-hover hover:text-foreground disabled:hover:bg-transparent",
        link: "text-primary underline-offset-4 not-disabled:hover:underline",
      },
      size: {
        xs: "h-7 rounded-md gap-1 px-2.5 text-xs has-[>svg,>[data-button-content]>svg]:px-2",
        default: "h-9 px-4 py-2 has-[>svg,>[data-button-content]>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg,>[data-button-content]>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg,>[data-button-content]>svg]:px-4",
        icon: "size-9 [@media(pointer:coarse)]:min-w-11",
        "icon-sm": "size-8 [@media(pointer:coarse)]:min-w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    loading?: boolean;
    loadingText?: React.ReactNode;
    preserveWidth?: boolean;
  };

function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  loadingText,
  preserveWidth = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, className }));
  if (asChild) {
    return (
      <Slot data-slot="button" className={classes} {...{ disabled, ...props }}>
        {children}
      </Slot>
    );
  }
  const fixed =
    loading && (preserveWidth || size === "icon" || size === "icon-sm");
  return (
    <button
      data-slot="button"
      {...props}
      className={cn(classes, fixed && "inline-grid place-items-center")}
      disabled={disabled || loading}
      aria-busy={loading ? true : props["aria-busy"]}
      aria-label={
        props["aria-label"] ??
        (fixed && typeof children === "string" ? children : undefined)
      }
      data-loading={loading ? "true" : undefined}
    >
      {fixed ? (
        <>
          <span
            data-button-content
            className="invisible inline-flex items-center gap-[inherit] [grid-area:1/1]"
          >
            {children}
          </span>
          <span className="[grid-area:1/1]">
            <Spinner size="sm" />
          </span>
        </>
      ) : loading ? (
        <>
          <Spinner size="sm" />
          {loadingText ?? children}
        </>
      ) : (
        children
      )}
    </button>
  );
}

function ButtonLoading(props: ButtonProps & { loading: boolean }) {
  return <Button {...props} />;
}

export { Button, ButtonLoading, buttonVariants };
