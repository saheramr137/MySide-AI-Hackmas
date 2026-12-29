import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";
import type { DatasetCell, DatasetFigure } from "@myside/contracts";

/**
 * The name of a result. Those that suggestions use are words of the page. Any other one is by the model, such as "total_cost", and
 * is only text.
 */
export function useMeasureName(): (name: string) => string {
  const { t } = useI18n();
  const known: Record<string, string> = t.data.measures;
  return (name) =>
    (Object.hasOwn(known, name) ? known[name] : undefined) ?? name.replaceAll("_", " ");
}

/** An exact value with its unit. A missing one says why, and is never shown as zero. */
export function FigureText({ figure }: { figure: DatasetFigure }) {
  const { t, formatDecimal, formatDay } = useI18n();
  const { value, unit, reason, byCurrency, rounded } = figure;
  const amount = (text: string, of: string | null): ReactNode => {
    const shown = formatDecimal(formatDay(text), of !== null && of !== "%");
    return (
      <bdi className="tabular-nums">
        {of === null ? shown : of === "%" ? `${shown}%` : `${shown} ${of}`}
      </bdi>
    );
  };
  if (byCurrency && byCurrency.length > 0) {
    return (
      <span className="flex flex-col gap-0.5">
        {byCurrency.map(({ currency, value: part }) => (
          <span key={currency}>
            {amount(part, currency)}
            {currency === null && (
              <span className="text-sm font-normal text-muted-foreground">
                {" "}
                {t.data.answer.noCurrency}
              </span>
            )}
          </span>
        ))}
      </span>
    );
  }
  if (value === null) {
    return (
      <span className="text-sm font-normal text-muted-foreground">
        {t.data.answer.reasons[reason ?? "no_values"]}
      </span>
    );
  }
  return (
    <span>
      {amount(value, unit)}
      {rounded && (
        <span className="text-xs font-normal text-muted-foreground"> {t.data.answer.rounded}</span>
      )}
    </span>
  );
}

/** A cell as it is in the dataset. */
export function CellText({ value }: { value: DatasetCell }) {
  const { t } = useI18n();
  if (value === null || value === "") {
    return <span className="text-muted-foreground">{t.data.answer.noValue}</span>;
  }
  if (typeof value === "boolean") return value ? t.data.answer.yes : t.data.answer.no;
  return (
    <bdi className={typeof value === "number" ? "tabular-nums" : "wrap-anywhere"}>
      {String(value)}
    </bdi>
  );
}

/** The name of a group: a value, a day or a period. The engine writes a yes or no column as "true" and "false". */
export function GroupText({ value }: { value: string | boolean | null }) {
  const { formatDay } = useI18n();
  if (value === "true" || value === "false") return <CellText value={value === "true"} />;
  return <CellText value={typeof value === "string" ? formatDay(value) : value} />;
}
