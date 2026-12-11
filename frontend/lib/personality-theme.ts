export type PersonalityAxisKey = "EI" | "SN" | "TF" | "JP";

export const AXIS_VISUALS: Record<
  PersonalityAxisKey,
  {
    bar: string;
    dot: string;
    pill: string;
    tile: string;
  }
> = {
  EI: {
    bar: "bg-gradient-to-r from-sky-500 to-cyan-400",
    dot: "bg-sky-500 shadow-[0_0_10px_rgba(14,165,233,0.55)]",
    pill: "border-sky-200/80 bg-sky-50/90 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/60 dark:text-sky-300",
    tile: "border-sky-300/60 bg-sky-500/10 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300",
  },
  SN: {
    bar: "bg-gradient-to-r from-emerald-500 to-teal-400",
    dot: "bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.55)]",
    pill: "border-emerald-200/80 bg-emerald-50/90 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300",
    tile: "border-emerald-300/60 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  TF: {
    bar: "bg-gradient-to-r from-violet-500 to-fuchsia-400",
    dot: "bg-violet-500 shadow-[0_0_10px_rgba(139,92,246,0.55)]",
    pill: "border-violet-200/80 bg-violet-50/90 text-violet-700 dark:border-violet-800/60 dark:bg-violet-950/60 dark:text-violet-300",
    tile: "border-violet-300/60 bg-violet-500/10 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300",
  },
  JP: {
    bar: "bg-gradient-to-r from-amber-500 to-orange-400",
    dot: "bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.55)]",
    pill: "border-amber-200/80 bg-amber-50/90 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300",
    tile: "border-amber-300/60 bg-amber-500/10 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  },
};

export function getTemperamentTheme(type?: string | null) {
  const code = (type ?? "").toUpperCase();
  if (code.includes("NT")) {
    return {
      surface:
        "border-violet-200/80 bg-gradient-to-br from-violet-500/10 via-card to-indigo-500/10 dark:border-violet-500/30 dark:from-violet-500/15 dark:via-card dark:to-indigo-500/15",
      glow: "bg-violet-500/20",
      badge:
        "border-violet-300/70 bg-violet-500/10 text-violet-700 dark:border-violet-500/30 dark:text-violet-300",
    };
  }
  if (code.includes("NF")) {
    return {
      surface:
        "border-emerald-200/80 bg-gradient-to-br from-emerald-500/10 via-card to-teal-500/10 dark:border-emerald-500/30 dark:from-emerald-500/15 dark:via-card dark:to-teal-500/15",
      glow: "bg-emerald-500/20",
      badge:
        "border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300",
    };
  }
  if (code.includes("S") && code.includes("J")) {
    return {
      surface:
        "border-sky-200/80 bg-gradient-to-br from-sky-500/10 via-card to-blue-500/10 dark:border-sky-500/30 dark:from-sky-500/15 dark:via-card dark:to-blue-500/15",
      glow: "bg-sky-500/20",
      badge:
        "border-sky-300/70 bg-sky-500/10 text-sky-700 dark:border-sky-500/30 dark:text-sky-300",
    };
  }
  if (code.includes("S") && code.includes("P")) {
    return {
      surface:
        "border-amber-200/80 bg-gradient-to-br from-amber-500/10 via-card to-orange-500/10 dark:border-amber-500/30 dark:from-amber-500/15 dark:via-card dark:to-orange-500/15",
      glow: "bg-amber-500/20",
      badge:
        "border-amber-300/70 bg-amber-500/10 text-amber-800 dark:border-amber-500/30 dark:text-amber-300",
    };
  }
  return {
    surface:
      "border-primary/25 bg-gradient-to-br from-primary/10 via-card to-sky-500/10 dark:border-primary/30 dark:from-primary/15 dark:via-card dark:to-sky-500/10",
    glow: "bg-primary/20",
    badge:
      "border-primary/30 bg-primary/10 text-primary dark:border-primary/40",
  };
}
