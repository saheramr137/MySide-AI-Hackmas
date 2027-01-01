import type { ReactNode } from "react";
import { segment, segments } from "@/components/ui/segments";
import { useI18n } from "@/i18n/i18n";

interface ResultChoiceProps {
  /** Those that a chart can show, by the names in the answer. */
  measures: readonly string[];
  value: string;
  nameOf: (measure: string) => ReactNode;
  onChoose: (measure: string) => void;
}

/** Which result the chart shows, if there are several. The table has them all, and nothing is calculated again. */
export function ResultChoice({ measures, value, nameOf, onChoose }: ResultChoiceProps) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t.data.answer.inChart} className={segments}>
      {measures.map((measure) => (
        <button
          key={measure}
          type="button"
          className={segment}
          aria-pressed={measure === value}
          onClick={() => onChoose(measure)}
        >
          <bdi className="min-w-0 text-start wrap-anywhere">{nameOf(measure)}</bdi>
        </button>
      ))}
    </div>
  );
}
