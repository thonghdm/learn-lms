export type PersonalityAxisKey = "EI" | "SN" | "TF" | "JP";

function axisVisuals(bar: string) {
  return {
    bar,
    dot: bar,
    pill: "border-border bg-muted text-foreground",
    tile: "border-border bg-muted text-foreground",
  };
}

export const AXIS_VISUALS = {
  EI: axisVisuals("bg-info"),
  SN: axisVisuals("bg-success"),
  TF: axisVisuals("bg-accent-foreground"),
  JP: axisVisuals("bg-warning"),
} satisfies Record<PersonalityAxisKey, ReturnType<typeof axisVisuals>>;
