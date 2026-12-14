import type { ComponentProps, ReactNode } from "react";
import { Slot } from "@radix-ui/react-slot";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "./button";
import { cn } from "@/lib/utils";

type SurfaceProps = ComponentProps<"article"> & { asChild?: boolean };

export function InteractiveCard({ asChild, className, ...props }: SurfaceProps) {
  const Root = asChild ? Slot : "article";
  return (
    <Root
      className={cn(
        "group/action interactive-card relative rounded-xl border bg-card text-card-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      {...props}
    />
  );
}

export function InteractiveRow({ asChild, className, ...props }: SurfaceProps) {
  const Root = asChild ? Slot : "article";
  return (
    <Root
      className={cn(
        "group/action interactive-row flex flex-col gap-2.5 px-3.5 py-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3.5",
        className,
      )}
      {...props}
    />
  );
}

export function ActionArrow({ className }: { className?: string }) {
  return (
    <ArrowRight
      aria-hidden="true"
      className={cn(
        "size-4 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:group-hover/action:translate-x-0.5",
        className,
      )}
    />
  );
}

const actionLinkClasses =
  "group/action inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 [@media(pointer:coarse)]:min-h-11";

export function CardFooterAction({
  label,
  href,
  stretched,
  children,
}: {
  label: ReactNode;
  href?: string;
  stretched?: boolean;
  children?: ReactNode;
}) {
  return (
    <div data-slot="card-footer-action" className="flex flex-wrap items-center gap-2 border-t pt-3">
      {children}
      {href ? (
        <ActionLink href={href} stretched={stretched} className="ml-auto shrink">
          {label}
        </ActionLink>
      ) : (
        <span className={cn(actionLinkClasses, "ml-auto shrink group-hover/action:underline")}>
          {label}
          <ActionArrow className="size-3.5 shrink-0" />
        </span>
      )}
    </div>
  );
}

export function ActionLink({
  stretched,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { stretched?: boolean }) {
  return (
    <Link
      className={cn(
        actionLinkClasses,
        stretched && "after:absolute after:inset-0",
        className,
      )}
      {...props}
    >
      {children}
      <ActionArrow className="size-3.5 shrink-0" />
    </Link>
  );
}

export function CardAction({ href, children }: Pick<ComponentProps<typeof Link>, "href" | "children">) {
  return (
    <Link
      href={href}
      className="group/focus w-full shrink-0 rounded-lg after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring sm:w-auto"
    >
      <span
        className={cn(
          buttonVariants(),
          "w-full justify-between rounded-lg font-semibold group-hover/focus:bg-primary-hover motion-safe:group-active/focus:scale-[0.97] sm:justify-center",
        )}
      >
        {children}
        <ActionArrow />
      </span>
    </Link>
  );
}
