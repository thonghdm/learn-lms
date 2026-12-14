import { SegmentedControl } from "@/components/ui/segmented-control";
import { useLocale } from "@/lib/i18n/use-locale";
import type { ExamPageSize } from "./types";

export function ExamPageSizeControl({
  value,
  onChange,
}: {
  value: ExamPageSize;
  onChange: (size: ExamPageSize) => void;
}) {
  const { t } = useLocale();
  const ex = t.learningCenter.assessments.exam;

  return (
    <SegmentedControl
      ariaLabel={ex.perPageLabel}
      size="sm"
      surface="muted"
      className="tabular-nums"
      value={String(value)}
      options={([1, 5, 10] as const).map((size) => ({
        value: String(size),
        label: ex.perPageOption(size),
      }))}
      onValueChange={(next) => onChange(Number(next) as ExamPageSize)}
    />
  );
}
