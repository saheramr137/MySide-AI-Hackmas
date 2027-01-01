import type { TimelineView } from "@myside/contracts";
import { cn } from "cn";
import { Sigma, TableProperties } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectButton } from "@/components/ui/select-button";
import { FigureText } from "@/features/datasets/figure";
import { useI18n } from "@/i18n/i18n";
import { keyOfMeasure, plainText, SignedFigure, sizeOf } from "../figures";
import { useExplore } from "../queries";
import type { Wish } from "../use-place";
import { Why } from "../why";
import { Arriving, itemIn, MAIN_FIGURE, Part, type ScreenProps } from "./shared";

type PointOf = TimelineView["points"][number];

/** One amount over all periods. Any of them can be looked at, also one without records, which stays a gap. */
export function TimelineScreen({ datasetId, source, focus, place }: ScreenProps) {
  const { t, locale, formatNumber } = useI18n();
  const words = t.focus.timeline;
  const wish: Wish = place.place.wish ?? {};
  const explored = useExplore(
    datasetId,
    focus.version,
    wish.measure ? { view: "timeline", measure: wish.measure } : null,
  );
  const view = (wish.measure ? explored.data?.timeline : focus.timeline) ?? focus.timeline;
  const [chosen, setChosen] = useState<string | null>(null);
  if (!view) return null;
  const { points, target, facts, measures } = view;
  const at = points.findIndex(({ key }) => key === chosen);
  // The latest one with a value says most before anybody has chosen.
  const index = at !== -1 ? at : points.findLastIndex(({ figure }) => figure !== null);
  const point = points[index];
  if (!point) return null;
  const records = (one: PointOf) =>
    place.open("records", { from: "timeline", subset: { kind: "period", period: one.period } });
  const goal = focus.items.find(
    ({ content }) =>
      content.kind === "goal" && keyOfMeasure(content.measure) === keyOfMeasure(view.measure),
  );
  return (
    <div className="@container flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="heading-lead">
            <bdi>{view.title[locale]}</bdi>
          </h3>
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1" aria-live="polite">
            <span className="heading-statement" style={MAIN_FIGURE}>
              {point.figure ? <FigureText figure={point.figure} /> : words.gap}
            </span>
            <span className="text-muted-foreground">
              <bdi>{point.name[locale]}</bdi>
            </span>
            {point.change && (
              <span>
                <bdi className="font-semibold">
                  <SignedFigure figure={point.change} />
                </bdi>{" "}
                <span className="text-muted-foreground">{words.against}</span>
              </span>
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            {point.figure === null ? (
              words.gapHelp
            ) : (
              <>
                {t.data.records(formatNumber(point.records))}.{" "}
                {point.isComplete ? t.focus.why.complete : t.focus.why.open}.
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {measures.length > 1 && (
            <SelectButton
              icon={Sigma}
              label={words.amount}
              value={keyOfMeasure(view.measure)}
              options={measures.map(({ measure, title }) => ({
                value: keyOfMeasure(measure),
                label: plainText(title[locale]),
              }))}
              onChoose={(key) => {
                const next = measures.find(({ measure }) => keyOfMeasure(measure) === key);
                if (next) place.note({ wish: { ...wish, measure: next.measure } });
              }}
            />
          )}
          <Button
            variant="outline"
            disabled={point.records === 0}
            data-control="period-records"
            onClick={() => records(point)}
          >
            <TableProperties aria-hidden />
            {words.records}
          </Button>
        </div>
      </div>
      {wish.measure && <Arriving query={explored} />}
      <Course view={view} index={index} onChoose={(next) => setChosen(points[next]?.key ?? null)} />
      <Part title={words.sequence}>
        <ol className="border-b *:border-t">
          {points.toReversed().map((one) => (
            <li key={one.key}>
              <button
                type="button"
                aria-pressed={one.key === point.key}
                onClick={() => setChosen(one.key)}
                className="focus-ring -mx-2.5 grid w-[calc(100%+1.25rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 rounded-md px-2.5 py-2.5 text-start transition-colors hover:bg-subtle aria-pressed:bg-accent @lg:grid-cols-[minmax(0,1fr)_10rem_8rem]"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 font-medium">
                  <bdi>{one.name[locale]}</bdi>
                  {one.figure !== null && !one.isComplete && <Badge>{words.open}</Badge>}
                </span>
                <span className="text-end font-semibold">
                  {one.figure ? (
                    <FigureText figure={one.figure} />
                  ) : (
                    <span className="font-normal text-muted-foreground">{words.gap}</span>
                  )}
                </span>
                <span className="text-end text-sm text-muted-foreground @max-lg:col-span-full">
                  {one.change && <SignedFigure figure={one.change} />}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </Part>
      <Why
        facts={facts}
        source={source}
        item={target ? itemIn(focus, goal?.id ?? null) : undefined}
      />
    </div>
  );
}

/** The line itself, from zero. Every period has its place, also an empty one, and can be chosen with the pointer, a finger or the arrow keys. */
function Course({
  view,
  index,
  onChoose,
}: {
  view: TimelineView;
  index: number;
  onChoose: (index: number) => void;
}) {
  const { t, locale, formatDecimal } = useI18n();
  const words = t.focus.timeline;
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const { points, target } = view;
  const values = points.flatMap(({ figure }) => (figure ? [sizeOf(figure)] : []));
  const high = Math.max(0, ...values, target ? sizeOf(target) : 0);
  const low = Math.min(0, ...values);
  const reach = high - low || 1;
  const x = (place: number) => ((place + 0.5) / points.length) * 100;
  const y = (value: number) => 100 - ((value - low) / reach) * 100;
  const across = (place: number) => (locale === "ar" ? 100 - x(place) : x(place));
  const line = points
    .map(({ figure }, place) => {
      if (!figure) return "";
      const isNext = points[place - 1]?.figure != null;
      return `${isNext ? "L" : "M"}${across(place)} ${y(sizeOf(figure))}`;
    })
    .join("");
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[event.key];
    const end = { Home: 0, End: points.length - 1 }[event.key];
    if (step === undefined && end === undefined) return;
    event.preventDefault();
    const turned = locale === "ar" && event.key.startsWith("Arrow") ? -(step ?? 0) : (step ?? 0);
    const next = end ?? Math.min(points.length - 1, Math.max(0, index + turned));
    onChoose(next);
    row.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };
  const isMany = points.length > 12;
  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-56 border-b @2xl:h-72">
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          {low < 0 && (
            <line
              x1="0"
              x2="100"
              y1={y(0)}
              y2={y(0)}
              className="stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={line}
            fill="none"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-unit-1"
          />
        </svg>
        {target && (
          <p
            className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-2 text-xs text-muted-foreground"
            style={{ top: `${y(sizeOf(target))}%` }}
          >
            <span className="h-px flex-1 border-t border-dashed border-foreground/50" />
            <span className="bg-card px-1">
              {words.target}: <FigureText figure={target} />
            </span>
          </p>
        )}
        <div
          ref={row}
          role="radiogroup"
          aria-label={words.choose}
          className="absolute inset-0 flex"
          onKeyDown={onKeyDown}
        >
          {points.map((point, place) => {
            const isChosen = place === index;
            return (
              <button
                key={point.key}
                type="button"
                role="radio"
                aria-checked={isChosen}
                aria-label={`${plainText(point.name[locale])}: ${point.figure?.value ? `${formatDecimal(point.figure.value)}${point.figure.unit ? ` ${point.figure.unit}` : ""}` : words.gap}`}
                tabIndex={isChosen ? 0 : -1}
                onClick={() => onChoose(place)}
                className={cn(
                  "focus-ring relative min-w-0 flex-1 cursor-pointer rounded-md -outline-offset-2! transition-colors hover:bg-subtle/70",
                  isChosen && "bg-accent/60",
                )}
              >
                {point.figure ? (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute start-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-3 rtl:translate-x-1/2",
                      point.isComplete ? "bg-unit-1" : "border-2 border-unit-1 bg-card",
                      isChosen ? "ring-ring" : "ring-card",
                    )}
                    style={{ top: `${y(sizeOf(point.figure))}%` }}
                  />
                ) : (
                  <span
                    aria-hidden
                    className="absolute inset-x-1/4 inset-y-0 rounded-md border border-dashed border-input"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div id={id} aria-hidden className="flex text-center text-xs text-muted-foreground">
        {points.map((point, place) => (
          <span key={point.key} className="min-w-0 flex-1 truncate px-0.5">
            {!isMany || place === 0 || place === points.length - 1 || place === index
              ? plainText(point.name[locale])
              : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
