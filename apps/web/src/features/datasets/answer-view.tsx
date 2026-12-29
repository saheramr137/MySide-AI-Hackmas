import { Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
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
import { CellText, FigureText, GroupText, useMeasureName } from "./figure";
import { chooseVisual, isComparison } from "./visual";

interface AnswerViewProps {
  answer: DatasetAnswer;
  /** How the person wants to see it. Without it, the best way is chosen. */
  display?: DatasetDisplay | undefined;
}

/** An answer: what was calculated, what to know about it, and how it came about. */
export function AnswerView({ answer, display }: AnswerViewProps) {
  const { t, formatNumber } = useI18n();
  const { result } = answer;
  const visual = chooseVisual(answer, display);
  const lines = result.kind === "records" ? result.rows.length : result.groups.length;
  return (
    <div className="@container flex flex-col gap-6">
      {lines === 0 ? (
        <p className="rounded-lg border px-5 py-8">{t.data.answer.empty}</p>
      ) : (
        <>
          {visual.kind === "bars" && (
            <div className="rounded-lg border p-5">
              <BarChart {...visual} />
            </div>
          )}
          {visual.kind === "line" && (
            <div className="rounded-lg border p-5">
              <LineChart {...visual} />
            </div>
          )}
          {visual.kind === "cards" && result.kind === "summary" ? (
            <Cards result={result} />
          ) : (
            <ResultTable answer={answer} />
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

function Cards({ result }: { result: Extract<DatasetResult, { kind: "summary" }> }) {
  const { t } = useI18n();
  const measureName = useMeasureName();
  const words = t.data.answer;
  const figures = Object.entries(result.groups[0]?.figures ?? {});
  return (
    <dl className="grid gap-4 @lg:grid-cols-2">
      {figures.map(([name, figure]) => (
        <div key={name} className="flex flex-col gap-1 rounded-lg border p-5">
          <dt className="text-sm text-muted-foreground">
            <bdi>{measureName(name)}</bdi>
          </dt>
          <dd className="text-2xl font-semibold wrap-anywhere">
            <FigureText figure={isComparison(figure) ? figure.current : figure} />
          </dd>
          {isComparison(figure) && (
            <dd className="flex flex-wrap gap-x-4 text-sm">
              <span>
                {words.previous}: <FigureText figure={figure.previous} />
              </span>
              <span>
                {words.change}: <FigureText figure={figure.change} />
              </span>
              <span>
                {words.changePercent}: <FigureText figure={figure.changePercent} />
              </span>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

const cell = "px-3 text-start align-top first:ps-4 last:pe-4";

function ResultTable({ answer: { result, groupedBy } }: { answer: DatasetAnswer }) {
  const { t } = useI18n();
  const measureName = useMeasureName();
  const words = t.data.answer;
  let head: ReactNode[];
  let rows: ReactNode[][];
  if (result.kind === "records") {
    head = result.columns.map((name) => <bdi key={name}>{name}</bdi>);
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
      ...groupedBy.map(({ field }) => <bdi key={field}>{field}</bdi>),
      ...names.flatMap((name) =>
        compared.includes(name)
          ? parts.map((part) => (
              <span key={name + part}>
                <bdi>{measureName(name)}</bdi>, {words[part]}
              </span>
            ))
          : [<bdi key={name}>{measureName(name)}</bdi>],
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
              <FigureText key={name + String(index)} figure={one} />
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
      className="focus-ring overflow-x-auto rounded-lg border"
    >
      <table className="w-full">
        <caption className="sr-only">{words.title}</caption>
        <thead>
          <tr className="bg-subtle text-sm text-muted-foreground">
            {head.map((name, index) => (
              <th key={index} scope="col" className={`${cell} py-2.5 font-medium`}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t">
              {row.map((value, column) =>
                column === 0 ? (
                  <th key={column} scope="row" className={`${cell} py-3 font-semibold`}>
                    {value}
                  </th>
                ) : (
                  <td key={column} className={`${cell} py-3 text-sm`}>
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

/** What could mislead somebody who reads only the numbers. It is never folded away. */
export function AnswerWarnings({ answer: { result, limitations } }: { answer: DatasetAnswer }) {
  const { t, formatNumber } = useI18n();
  const measureName = useMeasureName();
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
  return (
    <Notice
      tone={isSerious ? "urgent" : "neutral"}
      icon={isSerious ? TriangleAlert : Info}
      title={t.data.evidence.warnings}
    >
      <ul className="flex flex-col gap-1">
        {texts.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </Notice>
  );
}
