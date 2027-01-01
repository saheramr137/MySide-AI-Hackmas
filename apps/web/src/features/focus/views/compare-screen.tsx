import type { CompareView } from "@myside/contracts";
import { cn } from "cn";
import { ArrowRight, ChevronRight, Divide, Sigma, Table2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { segment, segments } from "@/components/ui/segments";
import { SelectButton } from "@/components/ui/select-button";
import { FigureText, GroupText } from "@/features/datasets/figure";
import { useI18n } from "@/i18n/i18n";
import { keyOfMeasure, plainText, SignedFigure, sizeOf, useShare } from "../figures";
import { useExplore } from "../queries";
import type { Wish } from "../use-place";
import { Why } from "../why";
import { Arriving, itemIn, MAIN_FIGURE, Part, type ScreenProps } from "./shared";
import { Waterfall } from "./waterfall";

type Row = CompareView["rows"][number];

/** Before and after beside each other, and every line with what it has changed. Another baseline is another calculation of the server. */
export function CompareScreen({ datasetId, source, focus, place }: ScreenProps) {
  const { t, locale } = useI18n();
  const words = t.focus.compare;
  const id = useId();
  const wish: Wish = place.place.wish ?? {};
  const isOther = Object.keys(wish).length > 0;
  const explored = useExplore(
    datasetId,
    focus.version,
    isOther && focus.compare
      ? {
          view: "compare",
          baseline: wish.baseline ?? focus.compare.baseline,
          ...(wish.by !== undefined && { by: wish.by }),
          ...(wish.measure && { measure: wish.measure }),
        }
      : null,
  );
  const [isTable, setTable] = useState(focus.look === "tables");
  const view = (isOther ? explored.data?.compare : focus.compare) ?? focus.compare;
  if (!view) return null;
  const { total, rows, facts, baseline, baselines, by, divisions, wantsMore } = view;
  const change = (next: Wish) => place.note({ wish: { ...wish, ...next } });
  const records = (label: Row["label"]) =>
    place.open("records", {
      from: "compare",
      subset: { kind: "group", by, label, period: facts.period },
    });
  const goal = focus.items.find(
    ({ content }) =>
      content.kind === "goal" && keyOfMeasure(content.measure) === keyOfMeasure(view.measure),
  );
  const isGood = (figure: Row["change"]) =>
    wantsMore === null || figure.value === null || sizeOf(figure) === 0
      ? null
      : sizeOf(figure) > 0 === wantsMore;
  return (
    <div className="@container flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3">
        {baselines.length > 1 && (
          <fieldset className={segments}>
            <legend className="sr-only">{words.against}</legend>
            {baselines.map((one) => (
              <label key={one.baseline} className={segment}>
                <input
                  type="radio"
                  name={id}
                  checked={baseline === one.baseline}
                  className="sr-only"
                  onChange={() => change({ baseline: one.baseline })}
                />
                <bdi>{one.name[locale]}</bdi>
              </label>
            ))}
          </fieldset>
        )}
        {divisions.length > 1 && (
          <SelectButton
            icon={Divide}
            label={`${words.by}: ${by}`}
            value={by}
            options={divisions.map((name) => ({ value: name, label: name }))}
            onChoose={(name) => change({ by: name })}
          />
        )}
        {focus.options.measures.length > 1 && (
          <SelectButton
            icon={Sigma}
            label={words.amount}
            value={keyOfMeasure(view.measure)}
            options={focus.options.measures.map(({ measure, text }) => ({
              value: keyOfMeasure(measure),
              label: plainText(text[locale]),
            }))}
            onChoose={(key) => {
              const chosen = focus.options.measures.find(
                ({ measure }) => keyOfMeasure(measure) === key,
              );
              if (chosen) change({ measure: chosen.measure });
            }}
          />
        )}
      </div>
      {isOther && <Arriving query={explored} />}
      <Totals view={view} isGood={isGood(total.change)} />
      {!isTable && <Waterfall view={view} />}
      <Part
        title={words.chart(view.title[locale])}
        aside={
          <Button variant="ghost" aria-pressed={isTable} onClick={() => setTable(!isTable)}>
            <Table2 aria-hidden />
            {isTable ? words.bars : words.table}
          </Button>
        }
      >
        {isTable ? (
          <ChangeTable view={view} />
        ) : (
          <ul className="border-b *:border-t">
            {rows.map((row, index) => (
              <Line
                key={String(row.label)}
                row={row}
                index={index}
                rows={rows}
                isGood={isGood(row.change)}
                onOpen={() => records(row.label)}
              />
            ))}
          </ul>
        )}
      </Part>
      <Why facts={facts} source={source} item={itemIn(focus, goal?.id ?? null)} />
    </div>
  );
}

function Totals({ view, isGood }: { view: CompareView; isGood: boolean | null }) {
  const { locale } = useI18n();
  const share = useShare();
  const { total, facts } = view;
  return (
    <div className="grid grid-cols-[auto_auto_1fr] items-end gap-x-4 gap-y-5 @xl:grid-cols-[auto_auto_auto_1fr] @xl:gap-x-8">
      <div>
        <p className="text-sm text-muted-foreground">
          <bdi>{facts.comparedName?.[locale]}</bdi>
        </p>
        <p className="figure text-muted-foreground">
          <FigureText figure={total.previous} />
        </p>
      </div>
      <ArrowRight aria-hidden className="mb-2 size-5 text-muted-foreground rtl:-scale-x-100" />
      <div>
        <p className="text-sm text-muted-foreground">
          <bdi>{facts.periodName[locale]}</bdi>
        </p>
        <p className="figure">
          <FigureText figure={total.current} />
        </p>
      </div>
      <div className="@max-xl:col-span-full @xl:justify-self-end @xl:text-end">
        <p className="text-sm text-muted-foreground">
          <bdi>{view.title[locale]}</bdi>
        </p>
        <p
          className={cn(
            "heading-statement tabular-nums",
            isGood === true && "text-safe",
            isGood === false && "text-urgent",
          )}
        >
          <span style={MAIN_FIGURE}>
            <SignedFigure figure={total.change} />
          </span>
          {total.changePercent.value !== null && (
            <span className="ms-3 text-lg font-medium text-muted-foreground">
              <bdi dir="ltr">
                {`${total.changePercent.value.startsWith("-") ? "−" : "+"}${share({ value: total.changePercent.value.replace("-", ""), unit: "%" })}`}
              </bdi>
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

/** One bar from the middle: to the end for more, and to the beginning for less. Where all go the same way, the middle is at the edge. */
function Line({
  row,
  rows,
  index,
  isGood,
  onOpen,
}: {
  row: Row;
  rows: readonly Row[];
  index: number;
  isGood: boolean | null;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const sizes = rows.map(({ change }) => sizeOf(change));
  const [most, least] = [Math.max(0, ...sizes), Math.max(0, ...sizes.map((one) => -one))];
  const all = most + least || 1;
  const size = sizeOf(row.change);
  const middle = (least / all) * 100;
  return (
    <li>
      <button
        type="button"
        data-control={`change-${index}`}
        onClick={onOpen}
        className="group focus-ring -mx-2.5 grid w-[calc(100%+1.25rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-1.5 rounded-md px-2.5 py-3 text-start transition-colors hover:bg-subtle @2xl:grid-cols-[10rem_minmax(0,1fr)_8rem_auto]"
      >
        <span className="min-w-0 font-medium wrap-anywhere">
          <GroupText value={row.label} />
          <span className="block text-sm font-normal text-muted-foreground">
            {row.previous.value === null ? (
              t.focus.compare.gone
            ) : (
              <FigureText figure={row.previous} />
            )}
            <ArrowRight aria-hidden className="mx-1 inline size-3.5 rtl:-scale-x-100" />
            {row.current.value === null ? (
              t.focus.compare.gone
            ) : (
              <FigureText figure={row.current} />
            )}
          </span>
        </span>
        <span
          aria-hidden
          className="relative h-7 @max-2xl:order-last @max-2xl:col-span-full @max-2xl:h-3"
        >
          <span
            className="absolute inset-y-0 w-px bg-input"
            style={{ insetInlineStart: `${middle}%` }}
          />
          <span
            className={cn(
              "absolute inset-y-0.5 transition-[width,inset-inline-start] duration-500 ease-out motion-reduce:transition-none",
              size >= 0 ? "rounded-e-md bg-unit-1" : "rounded-s-md bg-unit-2",
            )}
            style={{
              insetInlineStart: `${size >= 0 ? middle : middle - (-size / all) * 100}%`,
              width: `${(Math.abs(size) / all) * 100}%`,
            }}
          />
        </span>
        <span
          className={cn(
            "text-end font-semibold",
            isGood === true && "text-safe",
            isGood === false && "text-urgent",
          )}
        >
          <SignedFigure figure={row.change} />
        </span>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100"
        />
        <span className="sr-only">. {t.focus.timeline.records}</span>
      </button>
    </li>
  );
}

function ChangeTable({ view }: { view: CompareView }) {
  const { t, locale } = useI18n();
  const { rows, total, facts, by } = view;
  const cell = "px-3 py-2.5 first:ps-4 last:pe-4";
  return (
    <div
      role="region"
      aria-label={plainText(t.focus.compare.chart(view.title[locale]))}
      tabIndex={0}
      data-scrolls
      className="focus-ring overflow-x-auto rounded-xl border"
    >
      <table className="w-full">
        <thead>
          <tr className="bg-subtle text-start text-sm text-muted-foreground">
            <th scope="col" className={`${cell} text-start font-medium`}>
              <bdi>{by}</bdi>
            </th>
            {[
              facts.comparedName?.[locale] ?? "",
              facts.periodName[locale],
              t.focus.compare.change,
            ].map((name) => (
              <th key={name} scope="col" className={`${cell} text-end font-medium`}>
                <bdi>{name}</bdi>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, previous, current, change }) => (
            <tr key={String(label)} className="border-t">
              <th scope="row" className={`${cell} text-start font-medium`}>
                <GroupText value={label} />
              </th>
              <td className={`${cell} text-end`}>
                <FigureText figure={previous} />
              </td>
              <td className={`${cell} text-end`}>
                <FigureText figure={current} />
              </td>
              <td className={`${cell} text-end font-semibold`}>
                <SignedFigure figure={change} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t bg-subtle font-semibold">
            <th scope="row" className={`${cell} text-start`}>
              {t.data.measures.total}
            </th>
            <td className={`${cell} text-end`}>
              <FigureText figure={total.previous} />
            </td>
            <td className={`${cell} text-end`}>
              <FigureText figure={total.current} />
            </td>
            <td className={`${cell} text-end`}>
              <SignedFigure figure={total.change} />
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
