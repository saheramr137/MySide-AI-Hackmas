import { ArrowDown, ArrowUp, ChartColumn, Info, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { BarChart, LineChart } from "./charts";
import type {
  DatasetComparison,
  DatasetAnswer,
  DatasetDisplay,
  DatasetResult,
  DatasetFigure,
} from "@myside/contracts";
import { EvidencePanel } from "./evidence-panel";
import { CellText, FigureText, GroupText, isPartOfWhole, useMeasureName } from "./figure";
import { HeatMap } from "./heat-map";
import { ResultChoice } from "./result-choice";
import { chartsOf, chooseVisual, isComparison } from "./visual";

interface AnswerViewProps {
  answer: DatasetAnswer;
  /** How the person wants to see it. Without it, the best way is chosen. */
  display?: DatasetDisplay | undefined;
}

/** An answer: what was calculated, what to know about it, and how it came about. */
export function AnswerView({ answer, display }: AnswerViewProps) {
  const { t, formatNumber } = useI18n();
  const { result, sortedBy } = answer;
  const measureName = useMeasureName(result.evidence.calculations);
  const words = t.data.answer;
  /** The result that the person wants to see in the chart. */
  const [chosen, setChosen] = useState<string>();
  const visual = chooseVisual(answer, display, chosen);
  const measures = chartsOf(answer, display).map(({ measure }) => measure);
  const lines = result.kind === "records" ? result.rows.length : result.groups.length;
  const charted = "measure" in visual ? visual.measure : null;
  const name = charted === null ? "" : measureName(charted);
  const title = charted !== null && measures.length > 1 && (
    <ResultChoice measures={measures} value={charted} nameOf={measureName} onChoose={setChosen} />
  );
  const chart = { name, ...(title && { title }) };
  /** What the lines are ranked by, if there is something to rank. */
  const ranked =
    sortedBy?.by === "measure" && lines > 1
      ? sortedBy.of && sortedBy.of !== "current"
        ? `${measureName(sortedBy.name)}, ${words[sortedBy.of]}`
        : measureName(sortedBy.name)
      : null;
  const isOtherOrder =
    ranked !== null && (sortedBy?.name !== charted || (sortedBy?.of ?? "current") !== "current");
  return (
    <div className="@container flex flex-col gap-6">
      {lines === 0 ? (
        <p className="rounded-xl border px-5 py-8 text-muted-foreground">{t.data.answer.empty}</p>
      ) : (
        <>
          {visual.kind === "bars" && (
            <div className="flex flex-col gap-4 rounded-xl border p-5 @lg:p-6">
              <BarChart
                {...visual}
                {...chart}
                isPart={isPartOfWhole(result.evidence.calculations, visual.measure)}
              />
              {isOtherOrder && (
                <p className="text-sm text-muted-foreground">{words.orderStays(ranked)}</p>
              )}
            </div>
          )}
          {visual.kind === "heat" && (
            <div className="rounded-xl border p-5 @lg:p-6">
              <HeatMap {...visual} {...chart} />
            </div>
          )}
          {visual.kind === "line" && (
            <div className="rounded-xl border p-5 @lg:p-6">
              <LineChart {...visual} {...chart} />
            </div>
          )}
          {visual.kind === "cards" && result.kind === "summary" ? (
            <Cards result={result} />
          ) : (
            <div className="flex flex-col gap-2.5">
              {ranked !== null && (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Direction of={sortedBy?.direction} />
                  {words.rankedBy(ranked, sortedBy?.direction === "desc")}
                </p>
              )}
              <ResultTable answer={answer} charted={measures.length > 1 ? charted : null} />
            </div>
          )}
          {result.total > lines && (
            <p className="text-sm text-muted-foreground">
              {t.data.answer.lines(formatNumber(lines), formatNumber(result.total))}
            </p>
          )}
        </>
      )}
      <AnswerWarnings answer={answer} />
      <EvidencePanel answer={answer} />
    </div>
  );
}

const Direction = ({ of }: { of: "asc" | "desc" | undefined }) => {
  const Icon = of === "asc" ? ArrowUp : ArrowDown;
  return <Icon aria-hidden className="size-3.5 shrink-0" />;
};

function Cards({ result }: { result: Extract<DatasetResult, { kind: "summary" }> }) {
  const { t } = useI18n();
  const measureName = useMeasureName(result.evidence.calculations);
  const words = t.data.answer;
  const figures = Object.entries(result.groups[0]?.figures ?? {});
  return (
    <dl className="grid gap-px overflow-hidden rounded-xl border bg-border @lg:grid-cols-2">
      {figures.map(([name, figure]) => (
        <div
          key={name}
          className="flex flex-col gap-1.5 bg-card p-5 @lg:p-6 @lg:last:odd:col-span-2"
        >
          <dt className="text-sm font-medium text-muted-foreground">
            <bdi>{measureName(name)}</bdi>
          </dt>
          <dd className="figure wrap-anywhere">
            <FigureText
              figure={isComparison(figure) ? figure.current : figure}
              isPart={isPartOfWhole(result.evidence.calculations, name)}
            />
          </dd>
          {isComparison(figure) && (
            <dd className="mt-1 flex flex-col gap-1 border-t pt-3 text-sm">
              {(["previous", "change", "changePercent"] as const).map((part) => (
                <span key={part} className="flex flex-wrap justify-between gap-x-4">
                  <span className="text-muted-foreground">{words[part]}: </span>
                  <span className="font-medium">
                    <FigureText figure={figure[part]} isChange={part === "changePercent"} />
                  </span>
                </span>
              ))}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

const cell = "px-3 text-start align-top first:ps-4 last:pe-4 @md:first:ps-5 @md:last:pe-5";

interface ResultTableProps {
  answer: DatasetAnswer;
  /** The result that the chart shows, if it shows one of several. */
  charted: string | null;
}

export function ResultTable({
  answer: { result, groupedBy, sortedBy },
  charted,
}: ResultTableProps) {
  const { t } = useI18n();
  const measureName = useMeasureName(result.evidence.calculations);
  const words = t.data.answer;
  /** Whether the lines are in the order of this column. */
  const isOrder = (by: "field" | "measure", name: string, part = "current") =>
    sortedBy?.by === by && sortedBy.name === name && (sortedBy.of ?? "current") === part;
  let head: { name: ReactNode; isOrder: boolean; isCharted?: boolean }[];
  let rows: ReactNode[][];
  if (result.kind === "records") {
    head = result.columns.map((name) => ({
      name: <bdi>{name}</bdi>,
      isOrder: isOrder("field", name),
    }));
    rows = result.rows.map((row) =>
      row.map((value, index) => <CellText key={index} value={value} />),
    );
  } else {
    const names = Object.keys(result.groups[0]?.figures ?? {});
    const compared = names.filter((name) => {
      const figure = result.groups[0]?.figures[name];
      return figure && isComparison(figure);
    });
    const parts = ["current", "previous", "change", "changePercent"] as const;
    head = [
      ...groupedBy.map(({ field }) => ({
        name: <bdi>{field}</bdi>,
        isOrder: isOrder("field", field),
      })),
      ...names.flatMap((name) =>
        compared.includes(name)
          ? parts.map((part) => ({
              name: (
                <>
                  <bdi>{measureName(name)}</bdi>, {words[part]}
                </>
              ),
              isOrder: isOrder("measure", name, part),
              isCharted: name === charted && part === "current",
            }))
          : [
              {
                name: <bdi>{measureName(name)}</bdi>,
                isOrder: isOrder("measure", name),
                isCharted: name === charted,
              },
            ],
      ),
    ];
    const cells = (figure: DatasetFigure | DatasetComparison): DatasetFigure[] =>
      isComparison(figure) ? parts.map((part) => figure[part]) : [figure];
    rows = result.groups.map(({ by, figures }) => [
      ...by.map((value, index) => <GroupText key={index} value={value} />),
      ...names.flatMap((name) => {
        const figure = figures[name];
        return figure
          ? cells(figure).map((one, index) => (
              <FigureText
                key={name + String(index)}
                figure={one}
                isChange={parts[index] === "changePercent"}
                isPart={isPartOfWhole(result.evidence.calculations, name)}
              />
            ))
          : [null];
      }),
    ]);
  }
  return (
    // A dataset can have many columns, so only the table scrolls sideways.
    <div
      role="region"
      aria-label={words.title}
      tabIndex={0}
      data-scrolls
      className="focus-ring overflow-x-auto rounded-xl border"
    >
      <table className="w-full">
        <caption className="sr-only">{words.title}</caption>
        <thead>
          <tr className="bg-subtle text-sm text-muted-foreground">
            {head.map(({ name, isOrder: isOrdered, isCharted }, index) => (
              <th
                key={index}
                scope="col"
                className={`${cell} py-2.5 ${isOrdered ? "font-semibold text-foreground" : "font-medium"}`}
                {...(isOrdered && {
                  "aria-sort": sortedBy?.direction === "asc" ? "ascending" : "descending",
                })}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span>{name}</span>
                  {isOrdered && <Direction of={sortedBy?.direction} />}
                  {isCharted && (
                    <>
                      <ChartColumn aria-hidden className="size-3.5 shrink-0" />
                      <span className="sr-only">, {words.charted}</span>
                    </>
                  )}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t transition-colors hover:bg-subtle/60">
              {row.map((value, column) =>
                column === 0 ? (
                  <th key={column} scope="row" className={`${cell} py-2.5 font-semibold`}>
                    {value}
                  </th>
                ) : (
                  <td key={column} className={`${cell} py-2.5 text-sm`}>
                    {value}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface AnswerWarningsProps {
  answer: DatasetAnswer;
  /** In a small picture, where a box of its own would be louder than the number. */
  isQuiet?: boolean;
}

/** What could mislead somebody who reads only the numbers. It is never folded away. */
export function AnswerWarnings({ answer, isQuiet = false }: AnswerWarningsProps) {
  const { result, limitations } = answer;
  const { t, formatNumber } = useI18n();
  const measureName = useMeasureName(result.evidence.calculations);
  const texts = [
    ...limitations
      .filter((limit) => limit !== "only_records_you_may_see")
      .map((limit) => t.data.evidence.limits[limit]),
    ...result.evidence.warnings.map(({ code, field, measure, count = 0 }) =>
      t.data.warnings[code]({
        // Isolated, so that a name in another script does not turn the sentence around.
        name: `\u2068${field ?? measureName(measure ?? "")}\u2069`,
        count: formatNumber(count),
      }),
    ),
  ];
  if (texts.length === 0) return null;
  const isSerious = result.evidence.warnings.some(({ code }) =>
    ["conflicting_values", "value_not_found", "mixed_currency"].includes(code),
  );
  const list = (
    <ul className="flex flex-col gap-1">
      {texts.map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
  if (isQuiet && !isSerious) {
    return (
      <div className="flex gap-2 text-sm text-pretty text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        {list}
      </div>
    );
  }
  return (
    <Notice
      tone={isSerious ? "urgent" : "neutral"}
      icon={isSerious ? TriangleAlert : Info}
      title={t.data.evidence.warnings}
    >
      {list}
    </Notice>
  );
}
