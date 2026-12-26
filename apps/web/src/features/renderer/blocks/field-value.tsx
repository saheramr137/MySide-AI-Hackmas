import { CircleAlert } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import type { FieldValue } from "../dataset";

export function FieldValueView({ value }: { value: FieldValue | undefined }) {
  const { t, formatClockTime } = useI18n();
  if (!value) return <span className="text-muted-foreground">{t.view.notSet}</span>;

  switch (value.kind) {
    case "text":
      return <bdi>{value.text}</bdi>;
    case "status":
      return value.tone === "attention" ? (
        <span className="flex items-center gap-1.5 font-medium text-urgent">
          <CircleAlert aria-hidden className="size-4 shrink-0" />
          {value.label}
        </span>
      ) : (
        <span>{value.label}</span>
      );
    case "time":
      return (
        <time dateTime={value.value} className="whitespace-nowrap tabular-nums">
          {formatClockTime(value.value)}
        </time>
      );
    case "progress":
      return <Progress done={value.done} total={value.total} />;
  }
}

function Progress({ done, total }: { done: number; total: number }) {
  const { t, formatNumber } = useI18n();
  const percent = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <span className="flex items-center gap-3">
      <span className="whitespace-nowrap tabular-nums">
        {t.view.progress(formatNumber(done), formatNumber(total))}
      </span>
      <span
        aria-hidden
        className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-muted sm:block"
      >
        <span
          className="block h-full rounded-full bg-foreground"
          style={{ width: `${percent}%` }}
        />
      </span>
    </span>
  );
}
