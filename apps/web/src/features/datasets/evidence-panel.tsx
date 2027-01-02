import { Calculator, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";
import type { DatasetCell, DatasetAnswer, DatasetFilter } from "@myside/contracts";
import { useMeasureName } from "./figure";

/** How the server calculated an answer. Every word comes from the evidence, and none from a model. */
export function EvidencePanel({ answer }: { answer: DatasetAnswer }) {
  const { t, formatNumber, formatDecimal } = useI18n();
  const words = t.data.evidence;
  const { evidence } = answer.result;
  const { rows, filters, calculations } = evidence;
  const measureName = useMeasureName(calculations);
  const undecided = filters.reduce((sum, filter) => sum + filter.undecided, 0);
  return (
    <details open className="group @container rounded-xl bg-subtle">
      <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-5 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2.5">
          <Calculator aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          {words.title}
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="grid gap-x-10 gap-y-4 px-5 pt-1 pb-5 text-sm @xl:grid-cols-2">
        <div className="@xl:col-span-2">
          <p>{words.used(formatNumber(rows.used), formatNumber(rows.considered))}</p>
          {rows.excluded.byFilters > 0 && (
            <p className="text-muted-foreground">
              {words.excluded(formatNumber(rows.excluded.byFilters))}
              {undecided > 0 && ` (${words.undecided(formatNumber(undecided))})`}
            </p>
          )}
          {rows.excluded.outsidePeriods > 0 && (
            <p className="text-muted-foreground">
              {words.outside(formatNumber(rows.excluded.outsidePeriods))}
            </p>
          )}
        </div>
        <Part title={words.filters}>
          {filters.length === 0 ? (
            <p>{words.all}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {filters.map((filter, index) => (
                <li key={index}>
                  <Condition filter={filter} />
                </li>
              ))}
            </ul>
          )}
        </Part>
        {calculations.length > 0 && (
          <Part title={words.calculations}>
            <ul className="flex flex-col gap-1">
              {calculations.map(({ measure, method, fields, wholes, beyond }) => (
                <li key={measure}>
                  <bdi className="font-medium">{measureName(measure)}</bdi>: {words.methods[method]}{" "}
                  <Names names={fields} />
                  {wholes?.map((whole, index) => (
                    <p key={index} className="text-muted-foreground">
                      {words.whole(
                        whole.value === null
                          ? t.data.answer.reasons[whole.reason ?? "no_values"]
                          : `\u2068${formatDecimal(whole.value, whole.unit !== null)}${whole.unit ? ` ${whole.unit}` : ""}\u2069`,
                        beyond ? beyond.map((name) => `\u2068${name}\u2069`).join(", ") : null,
                      )}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {answer.groupedBy.length > 0 && (
          <Part title={words.groups}>
            <ul className="flex flex-col gap-1">
              {answer.groupedBy.map(({ field, bucket }) => (
                <li key={field}>
                  <bdi>{field}</bdi>
                  {bucket && ` (${words.buckets[bucket]})`}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {answer.periods && <Periods periods={answer.periods} />}
        <p className="text-pretty text-muted-foreground @xl:col-span-2">
          {words.source(formatNumber(evidence.dataset.version))}{" "}
          {words.limits.only_records_you_may_see}
        </p>
      </div>
    </details>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-1">
    <h3 className="font-medium text-muted-foreground">{title}</h3>
    {children}
  </div>
);

function Periods({ periods }: { periods: NonNullable<DatasetAnswer["periods"]> }) {
  const { t, formatDay } = useI18n();
  return (
    <Part title={t.data.evidence.periods}>
      {(["current", "previous"] as const).map((name) => (
        <p key={name}>
          {t.data.answer[name]}: <bdi>{formatDay(periods[name].from)}</bdi> –{" "}
          <bdi>{formatDay(periods[name].to)}</bdi>
        </p>
      ))}
    </Part>
  );
}

function Names({ names }: { names: readonly string[] }) {
  return names.map((name, index) => (
    <span key={index}>
      {index > 0 && " / "}
      <bdi>{name}</bdi>
    </span>
  ));
}

function Condition({ filter }: { filter: DatasetFilter }) {
  const { t, formatDay } = useI18n();
  const words = t.data.evidence;
  const { field, op, value, values, from, to, currency } = filter;
  const text = (one: DatasetCell) =>
    typeof one === "boolean"
      ? one
        ? t.data.answer.yes
        : t.data.answer.no
      : formatDay(String(one));
  const given =
    values !== undefined
      ? values.map(text)
      : from !== undefined && to !== undefined
        ? [text(from), text(to)]
        : value !== undefined
          ? [text(value)]
          : [];
  return (
    <>
      <bdi className="font-medium">{field}</bdi> {words.ops[op]}{" "}
      {given.map((one, index) => (
        <span key={index}>
          {index > 0 && (op === "between" ? ` ${words.and} ` : ", ")}
          <bdi>{one}</bdi>
        </span>
      ))}
      {currency && (
        <>
          {" "}
          <bdi>{currency}</bdi>
        </>
      )}
    </>
  );
}
