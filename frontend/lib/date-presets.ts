export function toLocalDateTimeInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function buildOpenPreset(preset: "tomorrow" | "nextMonday") {
  const target = new Date();
  if (preset === "tomorrow") {
    target.setDate(target.getDate() + 1);
  } else {
    const day = target.getDay();
    const daysUntilMonday = ((8 - day) % 7) || 7;
    target.setDate(target.getDate() + daysUntilMonday);
  }
  target.setHours(8, 0, 0, 0);
  return toLocalDateTimeInput(target);
}
