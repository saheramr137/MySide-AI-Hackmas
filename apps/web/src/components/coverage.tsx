import { sumQuantity, type Simulation } from "@myside/contracts";
import { Units } from "@/components/units";
import { useI18n } from "@/i18n/i18n";

/** How much of the work a view shows, in marks and in numbers. */
export function Coverage({ simulation }: { simulation: Simulation }) {
  const { t, formatNumber } = useI18n();
  const hidden = sumQuantity(simulation.hidden);
  return (
    <span className="flex flex-col gap-1.5 text-sm font-medium tabular-nums">
      <Units
        filled={simulation.shown}
        total={simulation.total}
        rest="hidden"
        className="gap-0.75 *:size-2"
      />
      <span className={hidden > 0 ? "text-urgent" : "text-safe"}>
        {t.view.coverage(
          formatNumber(simulation.shown),
          formatNumber(simulation.total),
          hidden > 0 ? formatNumber(hidden) : null,
        )}
      </span>
    </span>
  );
}
