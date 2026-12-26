import { CircleAlert } from "lucide-react";
import { Units } from "@/components/units";
import { useI18n } from "@/i18n/i18n";
import type { FieldValue } from "../dataset";
import { Slots } from "./slots";

export function FieldValueView({
  value,
  hidden,
}: {
  value: FieldValue | undefined;
  hidden?: boolean;
}) {
  const { t, formatClockTime, formatNumber } = useI18n();
  if (!value) return <span className="text-muted-foreground">{t.view.notSet}</span>;

  switch (value.kind) {
    case "text":
      return <bdi>{value.text}</bdi>;
    case "status":
      return value.tone === "attention" ? (
        <span className="flex items-center gap-1.5 font-semibold text-urgent">
          <CircleAlert aria-hidden className="size-4 shrink-0" />
          {value.label}
        </span>
      ) : (
        <span>{value.label}</span>
      );
    case "time":
      return (
        <span className="flex flex-wrap items-baseline gap-x-2 whitespace-nowrap tabular-nums">
          <time dateTime={value.value} className="font-medium">
            {formatClockTime(value.value)}
          </time>
          {value.minutesLeft !== undefined && (
            <span
              className={
                value.tone === "attention" ? "font-medium text-urgent" : "text-muted-foreground"
              }
            >
              {t.view.timeLeft(value.minutesLeft, formatNumber)}
            </span>
          )}
        </span>
      );
    case "progress":
      return (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-medium whitespace-nowrap tabular-nums">
            {t.view.progress(formatNumber(value.done), formatNumber(value.total))}
          </span>
          <Units filled={value.done} total={value.total} className="max-sm:hidden" />
        </span>
      );
    case "slots":
      return <Slots capacity={value.capacity} groups={value.groups} hidden={hidden ?? false} />;
  }
}
