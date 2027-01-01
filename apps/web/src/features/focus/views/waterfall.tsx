import type { CompareView } from "@myside/contracts";
import { cn } from "cn";
import { FigureText, GroupText } from "@/features/datasets/figure";
import { useI18n } from "@/i18n/i18n";
import { plainText, SignedFigure, sizeOf } from "../figures";

type Steps = NonNullable<CompareView["steps"]>;
type Step = Steps[number];

interface Placed extends Step {
  /** Where its bar begins and ends, from 0 at the bottom to 1 at the top. */
  low: number;
  high: number;
  /** Where the next one goes on. */
  level: number;
}
/** Only lengths and places on the screen. What people read is always the exact text. Zero is always there, so no bar looks longer than it is. */
export function placed(steps: Steps): Placed[] {
  let level = 0;
  const ends = steps.map(({ kind, figure }) => {
    const before = kind === "start" || kind === "end" ? 0 : level;
    level = kind === "start" || kind === "end" ? sizeOf(figure) : level + sizeOf(figure);
    return [before, level] as const;
  });
  const [least, most] = [Math.min(0, ...ends.flat()), Math.max(0, ...ends.flat())];
  const at = (value: number) => (most === least ? 0 : (value - least) / (most - least));
  return steps.map((step, index) => {
    const [from, to] = ends[index] ?? [0, 0];
    return { ...step, low: at(Math.min(from, to)), high: at(Math.max(from, to)), level: at(to) };
  });
}

/** Below this part of the height a change is a line, and a picture of it would say that nothing has happened. */
const VISIBLE = 0.06;

/** From the one total to the other: each line takes the sum up or down, and the last bar is what all of them come to. */
export function Waterfall({ view }: { view: CompareView }) {
  const { t, locale } = useI18n();
  const words = t.focus.compare;
  const { facts, driver } = view;
  const all = placed(view.steps ?? []);
  const largest = Math.max(
    0,
    ...all.map(({ kind, low, high }) => (kind === "change" || kind === "others" ? high - low : 0)),
  );
  // The scale always begins at zero. So beside large totals small changes are left to the list, which compares them with each other. So is a single one.
  if (largest < VISIBLE) {
    return driver ? (
      <p className="max-w-prose text-lg font-medium text-pretty">
        <bdi>{driver[locale]}</bdi>
      </p>
    ) : null;
  }
  const nameOf = ({ kind, label }: Step) =>
    kind === "start" ? (
      <bdi>{facts.comparedName?.[locale]}</bdi>
    ) : kind === "end" ? (
      <bdi>{facts.periodName[locale]}</bdi>
    ) : kind === "others" ? (
      words.others
    ) : (
      <GroupText value={label} />
    );
  return (
    <figure className="flex flex-col gap-5 rounded-xl border p-5 @lg:p-6">
      <figcaption className="flex flex-col gap-1">
        <h3 className="heading-section">{words.steps}</h3>
        {driver && (
          <p className="max-w-prose text-pretty text-muted-foreground">
            <bdi>{driver[locale]}</bdi>
          </p>
        )}
      </figcaption>
      {/* The lines below and the table have the same values, and are easier to read aloud. */}
      <div
        role="img"
        aria-label={`${words.steps}: ${plainText(driver?.[locale] ?? view.title[locale])}`}
        // On a small screen many steps would be too narrow for their names. The list below says the same.
        className={cn("grid grid-flow-col auto-cols-fr", all.length > 4 && "@max-xl:hidden")}
      >
        {all.map((step, index) => {
          const { kind, figure, low, high, level } = step;
          const isTotal = kind === "start" || kind === "end";
          const isLess = !isTotal && sizeOf(figure) < 0;
          return (
            <div key={index} className="flex min-w-0 flex-col gap-2.5">
              <div className="relative h-52 border-b border-input pt-7">
                <div className="relative mx-auto h-full w-6">
                  {/* The bar itself, with its number on the end that it has moved to. */}
                  <span
                    className={cn(
                      "absolute inset-x-0 min-h-0.5 transition-[height,bottom] duration-500 ease-out motion-reduce:transition-none",
                      isTotal
                        ? "rounded-t-sm bg-input"
                        : isLess
                          ? "rounded-b-sm bg-unit-2"
                          : "rounded-t-sm bg-unit-1",
                      kind === "others" && "opacity-70",
                    )}
                    style={{ bottom: `${low * 100}%`, height: `${(high - low) * 100}%` }}
                  />
                  <span
                    className={cn(
                      "absolute start-1/2 -translate-x-1/2 text-sm font-semibold whitespace-nowrap rtl:translate-x-1/2",
                      isTotal && "text-base",
                    )}
                    style={{ bottom: `calc(${high * 100}% + 0.25rem)` }}
                  >
                    {isTotal ? <FigureText figure={figure} /> : <SignedFigure figure={figure} />}
                  </span>
                </div>
                {/* Leads to where the next one goes on. */}
                {index < all.length - 1 && (
                  <span
                    className="absolute start-[calc(50%+0.75rem)] h-px w-[calc(100%-1.5rem)] bg-input"
                    style={{ bottom: `calc((100% - 1.75rem) * ${level})` }}
                  />
                )}
              </div>
              <span
                className={cn(
                  "px-0.5 text-center text-xs text-balance wrap-break-word @md:text-sm",
                  isTotal ? "font-semibold" : "text-muted-foreground",
                )}
              >
                {nameOf(step)}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
