import { cn } from "cn";

// Written out in full so that Tailwind generates each class.
const SERIES = ["bg-unit-1", "bg-unit-2", "bg-unit-3", "bg-unit-4"] as const;

/** The color of one group of units, such as one customer's. Always shown with the group's name. */
export const seriesColor = (series: number) => SERIES[series % SERIES.length];

/** Beyond this, separate marks stop being countable and a proportional bar is clearer. */
export const MAX_MARKS = 24;

interface UnitsProps {
  /** Units that are done, or shown. */
  filled: number;
  total: number;
  /** What the rest means: still to do, or out of sight. */
  rest?: "open" | "hidden";
  className?: string;
}

/** One mark for each real unit, so a quantity can be seen as well as read. Always pair it with text. */
export function Units({ filled, total, rest = "open", className }: UnitsProps) {
  if (total > MAX_MARKS) {
    return (
      <span
        aria-hidden
        className={cn("block h-2 w-24 overflow-hidden rounded-full bg-muted", className)}
      >
        <span
          className="block h-full bg-foreground"
          style={{ width: `${Math.min(100, (filled / total) * 100)}%` }}
        />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn("flex flex-wrap gap-1", className)}>
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn(
            "size-2.5 rounded-full",
            index < filled
              ? "bg-foreground"
              : rest === "hidden"
                ? "border-[1.5px] border-dashed border-urgent"
                : "border-[1.5px] border-input",
          )}
        />
      ))}
    </span>
  );
}
