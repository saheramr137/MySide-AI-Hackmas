import { CircleAlert } from "lucide-react";
import { formatClockTime } from "@/lib/format";
import type { FieldValue } from "../dataset";

export function FieldValueView({ value }: { value: FieldValue | undefined }) {
  if (!value) return <span className="text-muted-foreground">Not set</span>;

  switch (value.kind) {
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
  const percent = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <span className="flex items-center gap-3">
      <span className="whitespace-nowrap tabular-nums">
        {done} of {total}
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
