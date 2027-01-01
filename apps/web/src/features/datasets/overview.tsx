import type { DiscoveryResponse } from "@myside/contracts";
import { cn } from "cn";
import { ArrowRight } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { AnswerWarnings } from "./answer-view";
import { BarChart, LineChart } from "./charts";
import { HeatMap } from "./heat-map";
import { FigureText, useMeasureName } from "./figure";
import { chooseVisual, isComparison } from "./visual";

type Insights = NonNullable<DiscoveryResponse["overview"]>;

interface OverviewProps {
  insights: DiscoveryResponse["overview"];
  /** Runs it as a question, with everything about how it was calculated. */
  onOpen: (question: { id: string; text: string }) => void;
}

/** By how many stand beside each other. */
const WIDTHS = ["", "@2xl:col-span-6", "@2xl:col-span-3", "@2xl:col-span-2"];

/** The single figures first, up to three on a line, and then the pictures in pairs, so that no line has a gap. */
function arranged(insights: Insights) {
  const isPicture = ({ answer }: Insights[number]) =>
    ["bars", "line"].includes(chooseVisual(answer).kind);
  const inLines = (group: Insights, most: number) =>
    group.map((insight, index) => {
      const lines = Math.ceil(group.length / most);
      const least = Math.floor(group.length / lines);
      const inFuller = (group.length % lines) * (least + 1);
      return { insight, width: index < inFuller ? least + 1 : least };
    });
  return [
    ...inLines(
      insights.filter((insight) => !isPicture(insight)),
      3,
    ),
    ...inLines(insights.filter(isPicture), 2),
  ];
}

/** A first look at a dataset. The server chose and calculated it from the columns, without a model. */
export function Overview({ insights, onOpen }: OverviewProps) {
  const { t, locale } = useI18n();
  const id = useId();
  const words = t.data.overview;
  return (
    <section aria-labelledby={id} className="@container flex flex-col gap-3">
      <div>
        <h2 id={id} className="heading-section">
          {words.title}
        </h2>
        <p className="text-sm text-muted-foreground">{insights ? words.help : words.none}</p>
      </div>
      {insights && (
        // One sheet with lines between its parts, which the ground shows through.
        <ul className="grid gap-px overflow-hidden rounded-xl border bg-border @2xl:grid-cols-6">
          {arranged(insights).map(({ insight, width }) => (
            <li
              key={insight.id}
              className={cn("@container flex flex-col gap-4 bg-card p-5", WIDTHS[width])}
            >
              <h3 className="text-sm font-medium text-muted-foreground">
                <bdi>{insight.title[locale]}</bdi>
              </h3>
              <Picture answer={insight.answer} />
              <AnswerWarnings isQuiet answer={insight.answer} />
              <Button
                variant="link"
                size="inline"
                className="mt-auto w-fit pt-1"
                onClick={() => onOpen({ id: insight.id, text: insight.question[locale] })}
              >
                {words.closer}
                <span className="sr-only">: {insight.title[locale]}</span>
                <ArrowRight aria-hidden className="rtl:-scale-x-100" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface PictureProps extends Pick<Insights[number], "answer"> {
  /** False where the name of the result stands above it already. */
  isNamed?: boolean;
}

export function Picture({ answer, isNamed = true }: PictureProps) {
  const { t, formatNumber } = useI18n();
  const measureName = useMeasureName(answer.result.evidence.calculations);
  const visual = chooseVisual(answer);
  const title = isNamed ? {} : { title: null };
  if (visual.kind === "bars")
    return <BarChart {...visual} name={measureName(visual.measure)} {...title} />;
  if (visual.kind === "heat")
    return <HeatMap {...visual} name={measureName(visual.measure)} {...title} />;
  if (visual.kind === "line")
    return <LineChart {...visual} name={measureName(visual.measure)} {...title} />;
  if (answer.result.kind === "records") return null;
  const { groups } = answer.result;
  if (visual.kind === "table") {
    return <p>{t.data.overview.groups(formatNumber(groups.length))}</p>;
  }
  return (
    <div className="flex flex-col gap-1">
      {Object.entries(groups[0]?.figures ?? {}).map(([name, figure]) => (
        <p key={name} className="figure wrap-anywhere">
          <FigureText figure={isComparison(figure) ? figure.current : figure} />
        </p>
      ))}
    </div>
  );
}
