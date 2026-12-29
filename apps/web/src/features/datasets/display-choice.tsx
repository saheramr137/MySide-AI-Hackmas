import type { DatasetDisplay } from "@myside/contracts";
import { ChartColumn, ChartLine, SquareSigma, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";

const ICONS = { table: Table2, kpi: SquareSigma, bar: ChartColumn, line: ChartLine };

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
    <div
      role="group"
      aria-label={words.label}
      className="flex flex-wrap gap-0.5 rounded-lg border p-0.5"
    >
      {displays.map((display) => {
        const Icon = ICONS[display];
        return (
          <Button
            key={display}
            variant={display === value ? "default" : "ghost"}
            aria-pressed={display === value}
            onClick={() => onChoose(display)}
          >
            <Icon aria-hidden />
            {words[display]}
          </Button>
        );
      })}
    </div>
  );
}
