import type { DiscoveryResponse } from "@myside/contracts";
import { ZoomIn } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { AnswerWarnings } from "./answer-view";
import { BarChart, LineChart } from "./charts";
import { FigureText } from "./figure";
import { chooseVisual, isComparison } from "./visual";

type Insights = NonNullable<DiscoveryResponse["overview"]>;

interface OverviewProps {
  insights: DiscoveryResponse["overview"];
  /** Runs it as a question, with everything about how it was calculated. */
  onOpen: (question: { id: string; text: string }) => void;
}

/** A first look at a dataset. The server chose and calculated it from the columns, without a model. */
export function Overview({ insights, onOpen }: OverviewProps) {
  const { t, locale } = useI18n();
  const id = useId();
  const words = t.data.overview;
  return (
    <section aria-labelledby={id} className="@container mt-8 flex flex-col gap-3">
      <div>
        <h2 id={id} className="text-lg font-semibold">
          {words.title}
        </h2>
        <p className="text-sm text-muted-foreground">{insights ? words.help : words.none}</p>
      </div>
      {insights && (
        <ul className="grid gap-4 @2xl:grid-cols-2">
          {insights.map((insight) => (
            <li key={insight.id} className="@container flex flex-col gap-4 rounded-lg border p-5">
              <h3 className="text-sm text-muted-foreground">
                <bdi>{insight.title[locale]}</bdi>
              </h3>
              <Picture answer={insight.answer} />
              <AnswerWarnings answer={insight.answer} />
              <Button
                variant="link"
                size="inline"
                className="mt-auto w-fit"
                onClick={() => onOpen({ id: insight.id, text: insight.question[locale] })}
              >
                <ZoomIn aria-hidden />
                {words.closer}
                <span className="sr-only">: {insight.title[locale]}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Picture({ answer }: Pick<Insights[number], "answer">) {
  const { t, formatNumber } = useI18n();
  const visual = chooseVisual(answer);
  if (visual.kind === "bars") return <BarChart {...visual} />;
  if (visual.kind === "line") return <LineChart {...visual} />;
  if (answer.result.kind === "records") return null;
  const { groups } = answer.result;
  if (visual.kind === "table") {
    return <p>{t.data.overview.groups(formatNumber(groups.length))}</p>;
  }
  return (
    <div className="flex flex-col gap-1">
      {Object.entries(groups[0]?.figures ?? {}).map(([name, figure]) => (
        <p key={name} className="text-2xl font-semibold wrap-anywhere">
          <FigureText figure={isComparison(figure) ? figure.current : figure} />
        </p>
      ))}
    </div>
  );
}
