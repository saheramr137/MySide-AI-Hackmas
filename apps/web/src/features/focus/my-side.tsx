import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowRight, Brain, CircleCheck, Info, MessageCircle, TriangleAlert } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button, Point } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { Greeting, Ring } from "./briefing";
import { together, useShare } from "./figures";
import { focusListQuery, focusQuery } from "./queries";
import { itemIn } from "./views/shared";
import { Why } from "./why";

const TONES = {
  risk: { icon: TriangleAlert, look: "text-urgent" },
  good: { icon: CircleCheck, look: "text-safe" },
  neutral: { icon: Info, look: "text-muted-foreground" },
} as const;

/**
 * What is this person's own on their first page: what they have to know about the data that they care about, before they ask. Only the data that they
 * have spoken of last is looked at, and no model. Nothing is claimed until they have said what matters to them.
 */
export function MySide({
  hasData,
  onTell,
}: {
  hasData: boolean;
  /** Leads to the box in which they can say it. */
  onTell: () => void;
}) {
  const { t, locale, formatNumber } = useI18n();
  const words = t.focus.home;
  const share = useShare();
  const id = useId();
  const list = useQuery(focusListQuery);
  const items = list.data?.items ?? [];
  const latest = items
    .filter(({ dataset }) => dataset !== null)
    .toSorted((one, other) => (one.confirmedAt < other.confirmedAt ? 1 : -1))[0]?.dataset;
  const focus = useQuery({ ...focusQuery(latest?.id ?? ""), enabled: latest !== undefined });
  const finding = focus.data?.finding;
  const briefing = focus.data?.briefing;
  // With no data there is nothing to wait for, and the page does not jump.
  if (!hasData) return null;
  if (list.isPending || (latest && focus.isPending)) {
    return <section aria-busy className="night dark min-h-52 rounded-xl" />;
  }
  if (!latest || !focus.data || !finding || !briefing) {
    return (
      <section
        aria-labelledby={id}
        className="night dark flex flex-col gap-4 overflow-clip rounded-xl p-5 sm:p-7"
      >
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-muted-foreground">{words.title}</p>
          <h2 id={id} className="heading-statement max-w-3xl text-balance">
            {words.none}
          </h2>
          <p className="max-w-prose text-pretty text-muted-foreground">{words.noneHelp}</p>
        </div>
        <Button className="w-fit" onClick={onTell}>
          {words.tell}
          <Point icon={MessageCircle} />
        </Button>
      </section>
    );
  }
  const { icon: Icon, look } = TONES[finding.tone];
  const goal = briefing.goals.find(({ itemId }) => itemId === finding.itemId);
  const facts =
    goal?.facts ??
    briefing.flags.find(({ itemId }) => itemId === finding.itemId)?.facts ??
    briefing.facts;
  const more = briefing.observations.filter(({ kind }) => kind !== "fact").slice(0, 2);
  return (
    <section
      aria-labelledby={id}
      className="night dark flex flex-wrap items-start gap-x-10 gap-y-6 overflow-clip rounded-xl p-5 sm:p-7"
    >
      <div className="@container flex min-w-0 flex-1 basis-112 flex-col gap-5 max-sm:basis-full">
        <div className="flex flex-col gap-2">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            <span>
              <span className="font-medium text-foreground">{words.title}</span>. <Greeting />
            </span>
            {finding.isNew && <Badge tone="preview">{t.focus.news.isNew}</Badge>}
          </p>
          <h2 id={id} className="heading-statement max-w-3xl text-balance">
            <bdi>{together(finding.text[locale])}</bdi>
          </h2>
          {finding.detail && (
            <p className="max-w-prose text-lg text-pretty">
              <bdi>{finding.detail[locale]}</bdi>
            </p>
          )}
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", look)} />
            <bdi>
              {words.source(`\u2068${latest.title}\u2069`, facts.periodName[locale])}.{" "}
              {finding.because[locale]}.
            </bdi>
          </p>
        </div>
        {more.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {more.map(({ kind, text }) => (
              <li key={text.en} className="text-pretty text-muted-foreground">
                <span className="sr-only">{t.focus.kinds[kind]}: </span>
                <bdi>{text[locale]}</bdi>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild>
            <Link
              to={`/data/${latest.id}?view=${finding.view}`}
              state={{ place: finding.itemId ? { itemId: finding.itemId } : {} }}
            >
              {t.focus.look}
              <Point icon={ArrowRight} />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/memory">
              <Brain aria-hidden />
              {t.focus.memory.link(formatNumber(items.length))}
            </Link>
          </Button>
        </div>
        <Why facts={facts} source={latest.title} item={itemIn(focus.data, finding.itemId)} />
      </div>
      {goal && (
        <div className="grid justify-items-center gap-3 max-xl:hidden">
          <Ring
            percent={Number(goal.reached.value ?? 0)}
            evenPace={goal.evenPace}
            isGood={finding.tone === "good"}
          >
            <span className="figure">{share(goal.reached)}</span>
          </Ring>
          <p className="max-w-40 text-center text-sm text-muted-foreground">
            <bdi>{goal.title[locale]}</bdi>
          </p>
        </div>
      )}
    </section>
  );
}
