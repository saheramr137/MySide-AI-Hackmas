import { cn } from "cn";
import { seriesColor } from "@/components/units";
import { useI18n } from "@/i18n/i18n";
import type { SlotGroup } from "../dataset";

interface SlotsProps {
  capacity: number;
  groups: readonly SlotGroup[];
  /** Marks the contents as out of sight. */
  hidden?: boolean;
}

/** A container drawn from above. Each place shows whose unit is in it, by color and by initial. */
export function Slots({ capacity, groups, hidden = false }: SlotsProps) {
  const { t, formatNumber } = useI18n();
  const places = groups.flatMap((group) => Array.from({ length: group.count }, () => group));
  const free = Math.max(0, capacity - places.length);
  const isDense = capacity > 12;

  return (
    <div className="flex flex-col gap-3">
      <div
        aria-hidden
        className={cn(
          "grid justify-center gap-2 rounded-lg p-4",
          hidden ? "bg-transparent" : "bg-muted",
          isDense && "gap-1 p-3",
        )}
        style={{
          gridTemplateColumns: `repeat(${Math.min(capacity, isDense ? 12 : 3)}, ${isDense ? "minmax(0, 1.25rem)" : "minmax(1.5rem, 2.75rem)"})`,
        }}
      >
        {places.map((group, index) => (
          <span
            key={index}
            className={cn(
              "grid aspect-square place-items-center rounded-full text-sm font-semibold",
              hidden
                ? "border-2 border-dashed border-urgent text-urgent"
                : cn("text-unit-foreground shadow-unit", seriesColor(group.series)),
            )}
          >
            {!isDense && Array.from(group.label)[0]}
          </span>
        ))}
        {Array.from({ length: free }, (_, index) => (
          <span
            key={`free-${index}`}
            className="aspect-square rounded-full border-[1.5px] border-dashed border-input"
          />
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {groups.map((group, index) => (
          <span key={index} className="flex items-center gap-1.5">
            {!hidden && (
              <span
                aria-hidden
                className={cn("size-2.5 rounded-full", seriesColor(group.series))}
              />
            )}
            <span>
              <bdi>{group.label}</bdi>{" "}
              <span className="font-semibold tabular-nums">{formatNumber(group.count)}</span>
            </span>
          </span>
        ))}
        {!hidden && (
          <span className="ms-auto text-muted-foreground tabular-nums">
            {free === 0 ? t.view.full : t.view.free(formatNumber(free))}
          </span>
        )}
      </p>
    </div>
  );
}
