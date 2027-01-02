import { useId, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";
import type { DatasetFigure } from "@myside/contracts";
import { FigureText, GroupText } from "./figure";
import type { Visual } from "./visual";

/** For a length on the screen only. What people read is always the exact text. */
const lengthOf = ({ value }: DatasetFigure) => Number(value ?? 0);

interface ChartProps {
  /** What the values are, in the words of the page. */
  name: string;
  /** In place of the name, where the person can choose another result. Null where the name stands above already. */
  title?: ReactNode;
}

/** One bar for each group, with its value beside it. */
export function BarChart({
  name,
  title,
  bars,
  isPart = false,
}: Extract<Visual, { kind: "bars" }> & ChartProps & { isPart?: boolean }) {
  const { t } = useI18n();
  const { current: now, previous: before, chart } = t.data.answer;
  const figures = bars.flatMap(({ current, previous }) =>
    previous ? [current, previous] : [current],
  );
  const longest = Math.max(...figures.map(lengthOf));
  const isComparison = bars.some(({ previous }) => previous !== null);
  const bar = (figure: DatasetFigure, isPrevious = false) => (
    <span className="flex items-center gap-2">
      {figure.value !== null && (
        <span
          aria-hidden
          className={`h-3.5 min-w-0.5 shrink-0 rounded-e-sm ${isPrevious ? "bg-input" : "bg-unit-1"}`}
          style={{ width: `${longest === 0 ? 0 : (lengthOf(figure) / longest) * 62}%` }}
        />
      )}
      <span className={`min-w-0 text-sm ${isPrevious ? "text-muted-foreground" : "font-medium"}`}>
        <FigureText figure={figure} isPart={isPart} />
      </span>
    </span>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm empty:hidden">
        {title === undefined ? <bdi className="font-semibold">{name}</bdi> : title}
        {isComparison && (
          <span className="flex gap-4 text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-unit-1" />
              {now}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-input" />
              {before}
            </span>
          </span>
        )}
      </div>
      {/* The table has the same values, and is easier to read aloud. */}
      <div role="img" aria-label={chart(name)}>
        <ul className="-mx-2.5 flex flex-col">
          {bars.map(({ label, current, previous }, index) => (
            <li
              key={index}
              className="grid items-center gap-x-4 gap-y-1 rounded-md px-2.5 py-1.5 transition-colors hover:bg-subtle @md:grid-cols-[9rem_1fr]"
            >
              <span className="text-sm wrap-anywhere text-muted-foreground">
                <GroupText value={label} />
              </span>
              <span className="flex flex-col gap-1">
                {bar(current)}
                {previous && bar(previous, true)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const HEIGHT = 100;

/** Values over time, from zero. A period without a value leaves a gap. */
export function LineChart({ name, title, points }: Extract<Visual, { kind: "line" }> & ChartProps) {
  const { t, locale } = useI18n();
  const id = useId();
  const [pointed, setPointed] = useState<number | null>(null);
  const first = points[0]?.at ?? 0;
  const span = (points.at(-1)?.at ?? 0) - first || 1;
  const highest = Math.max(...points.map(({ figure }) => lengthOf(figure))) || 1;
  const placed = points.map((point) => ({
    ...point,
    x: ((point.at - first) / span) * 100,
    y: (lengthOf(point.figure) / highest) * HEIGHT,
  }));
  // A new part begins after a period that is missing or has no value.
  const path = placed
    .map(({ at, x, y, figure }, index) => {
      if (figure.value === null) return "";
      const before = placed[index - 1];
      const isNext = before?.figure.value != null && at - before.at === 1;
      const across = locale === "ar" ? 100 - x : x;
      return `${isNext ? "L" : "M"}${across} ${HEIGHT - y}`;
    })
    .join("");
  const area = path
    .split("M")
    .filter(Boolean)
    .map((part) => {
      const places = part.split("L");
      const [start = ""] = places;
      const [from = ""] = start.split(" ");
      const [to = ""] = (places.at(-1) ?? "").split(" ");
      return places.length < 2 ? "" : `M${from} ${HEIGHT}L${part}L${to} ${HEIGHT}Z`;
    })
    .join("");
  const shown = placed[pointed ?? placed.length - 1];

  return (
    <div className="flex flex-col gap-4" onPointerLeave={() => setPointed(null)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        {title === undefined ? <bdi className="font-semibold">{name}</bdi> : title}
        {shown && (
          <span className="flex gap-2">
            <span className="text-muted-foreground">
              <GroupText value={shown.key} />
            </span>
            <span className="font-semibold">
              <FigureText figure={shown.figure} />
            </span>
          </span>
        )}
      </div>
      <div
        role="img"
        aria-label={t.data.answer.chart(name)}
        className="relative mx-1.5 h-40 border-b"
      >
        <svg
          aria-hidden
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <defs>
            <linearGradient id={`${id}-light`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--unit-1)" stopOpacity="0.26" />
              <stop offset="1" stopColor="var(--unit-1)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* The light under the line. It goes down where a part of the line begins and ends. */}
          <path d={area} fill={`url(#${id}-light)`} />
          <path
            d={path}
            fill="none"
            className="stroke-unit-1"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {placed.map(({ key, x, y, figure }, index) => (
          <span
            key={key}
            // Wider than the point, so that it is easy to meet.
            className="absolute inset-y-0 w-8 -translate-x-1/2 rtl:translate-x-1/2"
            style={{ insetInlineStart: `${x}%` }}
            onPointerEnter={() => setPointed(index)}
          >
            {pointed === index && <span className="absolute inset-y-0 start-1/2 w-px bg-input" />}
            {figure.value !== null && (
              <span
                className={`absolute start-1/2 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-unit-1 ring-2 rtl:translate-x-1/2 ${pointed === index ? "ring-ring" : "ring-card"}`}
                style={{ bottom: `${y}%` }}
              />
            )}
          </span>
        ))}
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        {[placed[0], placed.at(-1)].map(
          (point) => point && <GroupText key={point.key} value={point.key} />,
        )}
      </div>
    </div>
  );
}
