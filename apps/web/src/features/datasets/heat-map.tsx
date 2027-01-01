import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";
import { FigureText, GroupText } from "./figure";
import type { Visual } from "./visual";

/** From a little of the first colour to enough of it that letters still stand out, in both themes. */
const SHADES = { least: 8, most: 58 } as const;

/** Two divisions as a grid. Every place has its exact number, so that the colour only helps to find it, and an empty one is not zero. */
export function HeatMap({
  name,
  title,
  rows,
  columns,
  cells,
}: Extract<Visual, { kind: "heat" }> & { name: string; title?: ReactNode }) {
  const { t } = useI18n();
  const words = t.data.answer;
  const known = cells
    .flat()
    .flatMap((figure) => (figure?.value ? [{ figure, size: Number(figure.value) }] : []))
    .toSorted((one, other) => one.size - other.size);
  const [first, last] = [known[0], known.at(-1)];
  if (!first || !last) return null;
  const [least, most] = [first.size, last.size];
  const shadeOf = (size: number) => {
    const part = most === least ? 1 : (size - least) / (most - least);
    const share = SHADES.least + part * (SHADES.most - SHADES.least);
    return `color-mix(in oklab, var(--unit-1) ${share.toFixed(1)}%, var(--card))`;
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm empty:hidden">
        {title === undefined ? <bdi className="font-semibold">{name}</bdi> : title}
        <span className="flex items-center gap-2 text-muted-foreground">
          <FigureText figure={first.figure} />
          <span
            aria-hidden
            className="h-2.5 w-24 rounded-full rtl:-scale-x-100"
            style={{
              backgroundImage: `linear-gradient(to right, ${shadeOf(least)}, ${shadeOf(most)})`,
            }}
          />
          <FigureText figure={last.figure} />
        </span>
      </div>
      {/* The table has the same values, and is easier to read aloud. */}
      <div role="img" aria-label={words.chart(name)} className="overflow-x-auto pb-1" data-scrolls>
        <table className="w-full min-w-max border-separate border-spacing-0.5">
          <thead>
            <tr>
              <td />
              {columns.map((column) => (
                <th
                  key={column}
                  className="max-w-32 min-w-16 px-1.5 pb-1.5 align-bottom text-sm font-medium wrap-anywhere text-muted-foreground"
                >
                  <GroupText value={column} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, place) => (
              <tr key={row}>
                <th className="max-w-40 pe-3 text-start text-sm font-medium wrap-anywhere">
                  <GroupText value={row} />
                </th>
                {columns.map((column, index) => {
                  const figure = cells[place]?.[index] ?? null;
                  return (
                    <td
                      key={column}
                      className="h-11 rounded-sm text-center text-sm font-semibold ring-ring/70 hover:ring-2"
                      style={
                        figure?.value
                          ? { backgroundColor: shadeOf(Number(figure.value)) }
                          : undefined
                      }
                    >
                      {figure ? (
                        <FigureText figure={figure} />
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
