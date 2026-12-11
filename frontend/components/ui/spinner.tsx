import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const sizes = { xs: "size-3", sm: "size-3.5", md: "size-4", lg: "size-6" };

export function Spinner({
  className,
  label,
  size = "md",
}: {
  className?: string;
  label?: string;
  size?: keyof typeof sizes;
}) {
  const icon = (
    <Loader2
      aria-hidden="true"
      className={cn(sizes[size], "animate-spin", className)}
    />
  );
  if (!label) return icon;
  return (
    <span role="status" aria-live="polite" className="inline-flex items-center">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}
