import type {
  DatasetComparison,
  DatasetAnswer,
  DatasetDisplay,
  DatasetFigure,
} from "@myside/contracts";

/*
 * Chooses how an answer is shown, from the answer alone and always in the same way. A chart is only added when it
 * can say nothing wrong: one unit, no negative values, and never a missing value as zero. The table has everything.
 */

export interface Bar {
  label: string | null;
  current: DatasetFigure;
  previous: DatasetFigure | null;
}

export type Visual =
  /** Single figures. */
  | { kind: "cards" }
  | { kind: "bars"; measure: string; bars: Bar[] }
  | { kind: "line"; measure: string; points: { key: string; at: number; figure: DatasetFigure }[] }
  | { kind: "table" };

const MAX_BARS = 12;
const MIN_POINTS = 3;

export const isComparison = (
  figure: DatasetFigure | DatasetComparison,
): figure is DatasetComparison => "current" in figure;

/** The place of a period in a row of them, so that a missing one leaves a gap. Null if it is not one. */
export function placeOf(key: string, bucket: "day" | "month" | "quarter" | "year"): number | null {
  const [, year = "", rest = ""] = /^(\d{4})(?:-(.+))?$/.exec(key) ?? [];
  if (!year) return null;
  if (bucket === "year") return rest ? null : Number(year);
  if (bucket === "quarter") {
    const quarter = /^Q([1-4])$/.exec(rest)?.[1];
    return quarter ? Number(year) * 4 + Number(quarter) - 1 : null;
  }
  if (bucket === "month") {
    return /^(0[1-9]|1[0-2])$/.test(rest) ? Number(year) * 12 + Number(rest) - 1 : null;
  }
  const time = Date.parse(`${key}T00:00:00Z`);
  return Number.isNaN(time) ? null : time / 86_400_000;
}

/** Whether these can stand on one scale. */
function isDrawable(figures: readonly DatasetFigure[]): boolean {
  const known = figures.filter(({ value }) => value !== null);
  return (
    known.length >= 2 &&
    // The only use of a figure as a number: for lengths on the screen, never for a value that is shown.
    known.every(({ value }) => /^\d+(\.\d+)?$/.test(value ?? "")) &&
    new Set(known.map(({ unit }) => unit)).size === 1 &&
    figures.every(({ reason }) => reason !== "mixed_currency")
  );
}

/**
 * `wanted` is one of the displays that the server allows for this answer. Without it, the best one is chosen. A chart shows one
 * result: `measure` if the person has chosen it, or else the one that the lines are ranked by, so that both say the same.
 */
export function chooseVisual(
  answer: DatasetAnswer,
  wanted?: DatasetDisplay,
  measure?: string,
): Visual {
  const { groupedBy, result, sortedBy } = answer;
  if (result.kind === "records" || wanted === "table") return { kind: "table" };
  if (groupedBy.length === 0) return { kind: "cards" };
  const charts = chartsOf(answer, wanted);
  const ranked = sortedBy?.by === "measure" ? sortedBy.name : undefined;
  return (
    charts.find((one) => one.measure === measure) ??
    charts.find((one) => one.measure === ranked) ??
    charts[0] ?? { kind: "table" }
  );
}

export type Chart = Extract<Visual, { measure: string }>;

/** A chart for each result that can be drawn. */
export function chartsOf({ groupedBy, result }: DatasetAnswer, wanted?: DatasetDisplay): Chart[] {
  if (result.kind === "records" || wanted === "table") return [];
  const { groups } = result;
  const [grouping] = groupedBy;
  if (!grouping || groupedBy.length > 1 || groups.length < 2) return [];

  return Object.keys(groups[0]?.figures ?? {}).flatMap((measure): Chart[] => {
    const figures = groups.flatMap(({ figures: all }) => all[measure] ?? []);
    if (figures.length !== groups.length) return [];
    const simple = figures.flatMap((one) =>
      isComparison(one) ? [one.current, one.previous] : [one],
    );
    if (!isDrawable(simple)) return [];

    if (grouping.bucket && wanted !== "bar") {
      const { bucket } = grouping;
      const points = groups.flatMap(({ by }, index) => {
        const key = by[0];
        const at = typeof key === "string" ? placeOf(key, bucket) : null;
        const figure = figures[index];
        return typeof key === "string" && at !== null && figure && !isComparison(figure)
          ? [{ key, at, figure }]
          : [];
      });
      // Records without a date, or lines that are missing from the answer, would make the line wrong.
      if (points.length < groups.length || result.total > groups.length) return [];
      if (points.length < MIN_POINTS) return [];
      return [{ kind: "line", measure, points: points.sort((a, b) => a.at - b.at) }];
    }
    if (groups.length > MAX_BARS) return [];
    const bars = groups.map(({ by }, index) => {
      const figure = figures[index] as DatasetFigure | DatasetComparison;
      const label = by[0] ?? null;
      return {
        label: label === null ? null : String(label),
        ...(isComparison(figure)
          ? { current: figure.current, previous: figure.previous }
          : { current: figure, previous: null }),
      };
    });
    return [{ kind: "bars", measure, bars }];
  });
}
