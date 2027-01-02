import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";
import type { DatasetCell, DatasetEvidence, DatasetFigure } from "@myside/contracts";

type Calculations = DatasetEvidence["calculations"];
const METHODS = {
  sum: "total",
  sum_divided_by_count: "average",
  count_of_values: "values",
  lowest: "lowest",
  highest: "highest",
} as const;
/** A column that is called "Total cost" already says so. */
const SAYS_ITSELF: Partial<Record<Calculations[number]["method"], RegExp>> = {
  sum: /(?<!\p{L})(?:total|sum|إجمالي|اجمالي|مجموع)(?!\p{L})/iu,
  sum_divided_by_count: /(?<!\p{L})(?:average|avg|mean|متوسط)(?!\p{L})/iu,
};

/** Whether a result is a part of a whole. */
export const isPartOfWhole = (calculations: Calculations, name: string) =>
  calculations.some(({ measure, method }) => measure === name && method === "share_of_total");

/**
 * The name of a result, such as "Total Cost", from how the server calculated it. The names in a plan are by the model, such as
 * "total_cost", in one language only. They are used if nothing better is known, and are only text.
 */
export function useMeasureName(calculations: Calculations): (name: string) => string {
  const { t, locale } = useI18n();
  const { measures, measureOf } = t.data;
  /** A name in other letters than the page is kept together, so that the words around it stay in their order. */
  const own = (field: string) =>
    /\p{Script=Arabic}/u.test(field) === (locale === "ar") ? field : `\u2068${field}\u2069`;
  return (name) => {
    const known: Record<string, string> = measures;
    const plain =
      (Object.hasOwn(known, name) ? known[name] : undefined) ?? name.replaceAll("_", " ");
    const calculation = calculations.find(({ measure }) => measure === name);
    if (!calculation) return plain;
    const { method, fields } = calculation;
    const [first, second] = fields;
    if (method === "count_of_records") return measures.records;
    if (method === "share_of_total") {
      // Beside percentages, the currency in "Amount (EGP)" would say something wrong.
      const unit = calculation.wholes?.[0]?.unit;
      const bare = unit ? first?.replace(`(${unit})`, "").trim() : first;
      return bare && SAYS_ITSELF.sum?.test(bare)
        ? measureOf.part(own(bare))
        : measureOf.share(bare ? own(bare) : null);
    }
    if (first === undefined) return plain;
    if (method === "total_divided_by_total") {
      // With one name it could be either part.
      return second === undefined ? plain : measureOf.ratio(own(first), own(second));
    }
    return SAYS_ITSELF[method]?.test(first) ? first : measureOf[METHODS[method]](own(first));
  };
}

/** What was rounded already, as a sentence says it: two digits after the point, and more only for what is close to zero. */
export function shortened(value: string): string {
  const fraction = value.split(".")[1] ?? "";
  const most = /^-?0\.0/.test(value) ? Math.max(2, fraction.search(/[1-9]/) + 2) : 2;
  return new Intl.NumberFormat("en", {
    maximumFractionDigits: most,
    useGrouping: false,
  }).format(value as `${number}`);
}

/** An exact value with its unit. A missing one says why, and is never shown as zero. */
export function FigureText({
  figure,
  isChange = false,
  isPart = false,
}: {
  figure: DatasetFigure;
  /** Whether it is a change in percent. Of something new there is none, and nothing is missing. */
  isChange?: boolean;
  /** Whether it is a part of a whole. That it has no more than two digits after the point is no news then. */
  isPart?: boolean;
}) {
  const { t, formatDecimal, formatDay } = useI18n();
  const { value, unit, reason, byCurrency, rounded } = figure;
  const amount = (text: string, of: string | null): ReactNode => {
    const shown = formatDecimal(
      rounded ? shortened(text) : formatDay(text),
      of !== null && of !== "%",
    );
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
        {isChange && reason === "no_records"
          ? t.data.answer.isNew
          : t.data.answer.reasons[reason ?? "no_values"]}
      </span>
    );
  }
  return (
    <span>
      {amount(value, unit)}
      {rounded && !isPart && (
        <span className="text-xs font-normal text-muted-foreground"> {t.data.answer.rounded}</span>
      )}
    </span>
  );
}

/** Longer than any word that people write, such as an address on the web. It may break anywhere, or a column would be as wide as all of it. */
const ENDLESS = /\S{25}/u;

/** A cell as it is in the dataset. Its words stay whole, however narrow a column gets. */
export function CellText({ value }: { value: DatasetCell }) {
  const { t } = useI18n();
  if (value === null || value === "") {
    return <span className="text-muted-foreground">{t.data.answer.noValue}</span>;
  }
  if (typeof value === "boolean") return value ? t.data.answer.yes : t.data.answer.no;
  return (
    <bdi
      className={
        typeof value === "number"
          ? "tabular-nums"
          : ENDLESS.test(value)
            ? "wrap-anywhere"
            : "wrap-break-word"
      }
    >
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
