import { cn } from "@/lib/utils";

export const controlInteraction =
  "relative transition-[color,background-color,box-shadow,translate,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:not-disabled:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export function pillStyles(active: boolean) {
  return cn(
    controlInteraction,
    active
      ? "bg-accent font-semibold text-accent-foreground ring-1 ring-inset ring-accent-foreground/65"
      : "text-muted-foreground after:absolute after:inset-x-0 after:top-0 after:-bottom-px after:content-[''] not-disabled:hover:bg-surface-hover not-disabled:hover:text-foreground not-disabled:hover:shadow-control-hover motion-safe:not-disabled:hover:not-active:-translate-y-px",
  );
}
