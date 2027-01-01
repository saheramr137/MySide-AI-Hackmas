import type { DatasetDisplay } from "@myside/contracts";
import { ChartColumn, ChartLine, Grid3x3, SquareSigma, Table2 } from "lucide-react";
import { segment, segments } from "@/components/ui/segments";
import { useI18n } from "@/i18n/i18n";

const ICONS = { table: Table2, kpi: SquareSigma, bar: ChartColumn, line: ChartLine, heat: Grid3x3 };

interface DisplayChoiceProps {
  /** Those that can show this answer without saying anything wrong. The server decides. */
  displays: readonly DatasetDisplay[];
  value: DatasetDisplay;
  onChoose: (display: DatasetDisplay) => void;
}

/** How an answer looks. It never changes what is calculated. */
export function DisplayChoice({ displays, value, onChoose }: DisplayChoiceProps) {
  const { t } = useI18n();
  const words = t.data.displays;
  if (displays.length < 2) return null;
  return (
    <div role="group" aria-label={words.label} className={segments}>
      {displays.map((display) => {
        const Icon = ICONS[display];
        return (
          <button
            key={display}
            type="button"
            className={segment}
            aria-pressed={display === value}
            onClick={() => onChoose(display)}
          >
            <Icon aria-hidden className="max-sm:hidden" />
            {words[display]}
          </button>
        );
      })}
    </div>
  );
}
