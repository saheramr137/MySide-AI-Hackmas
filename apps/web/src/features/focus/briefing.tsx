import type { Briefing as Made, FocusResponse, GoalProgress } from "@myside/contracts";
import { cn } from "cn";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookmarkCheck,
  CircleCheck,
  CircleDashed,
  Gauge,
  Info,
  Minus,
  Scale,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useId, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, Point } from "@/components/ui/button";
import { FigureText } from "@/features/datasets/figure";
import { ResultTable } from "@/features/datasets/answer-view";
import { Picture } from "@/features/datasets/overview";
import { useMe } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";
import { plainText, sizeOf, together, useShare } from "./figures";
import type { Place } from "./use-place";
import { itemIn, MAIN_FIGURE, SinceFile, type ScreenProps } from "./views/shared";
import { Why } from "./why";

type Question = { id: string; text: string };
type OnOpen = (question: Question) => void;

/** The first thing somebody sees when they come back: one sentence, the evidence in a strip, and what to look at. */
export function BriefingScreen({
  focus,
  source,
  place,
  onOpen,
}: Omit<ScreenProps, "datasetId"> & {
  /** Runs it as a question, with everything about how it was calculated. */
  onOpen: OnOpen;
}) {
  const { briefing, look } = focus;
  if (!briefing) return null;
  return (
    <div className="@container flex flex-col gap-9">
      <Opening focus={focus} briefing={briefing} place={place} source={source} />
      {briefing.insight && <Closer insight={briefing.insight} place={place} onOpen={onOpen} />}
      <Evidence
        briefing={briefing}
        hasPriorities={focus.items.some(({ content }) => content.kind === "metrics")}
        place={place}
        onOpen={onOpen}
      />
      {/* Whoever wants exact figures gets them first. Whoever likes pictures reads what stands out before them. */}
      {look === "tables" ? (
        <>
          <Pictures briefing={briefing} isTable onOpen={onOpen} />
          <Attention briefing={briefing} onOpen={onOpen} />
        </>
      ) : (
        <>
          <Attention briefing={briefing} onOpen={onOpen} />
          <Pictures briefing={briefing} isTable={false} onOpen={onOpen} />
        </>
      )}
      <Next briefing={briefing} onOpen={onOpen} />
    </div>
  );
}

export function Greeting() {
  const { t } = useI18n();
  const { user } = useMe();
  const [first = user.name] = user.name.trim().split(/\s+/);
  const hour = new Date().getHours();
  const time = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  return t.focus.greeting[time](`\u2068${first}\u2069`);
}

function Opening({
  focus,
  briefing,
  place,
  source,
}: {
  focus: FocusResponse;
  briefing: Made;
  place: Place;
  source: string;
}) {
  const { t, locale, formatDay } = useI18n();
  const { finding, compare } = focus;
  const { name, comparedName, lastRecord, isComplete } = briefing;
  const facts =
    briefing.goals.find(({ itemId }) => itemId === finding?.itemId)?.facts ??
    briefing.flags.find(({ itemId }) => itemId === finding?.itemId)?.facts ??
    briefing.facts;
  const wanted = finding && finding.view !== "briefing" ? finding.view : null;
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5">
        <p className="text-muted-foreground">
          <Greeting />
        </p>
        <h3 className="heading-statement max-w-4xl text-balance">
          <bdi>{together((finding?.text ?? briefing.headline)[locale])}</bdi>
        </h3>
        {finding?.detail && (
          <p className="flex max-w-prose flex-wrap items-center gap-2 text-lg text-pretty">
            {finding.isNew && <Badge tone="preview">{t.focus.news.isNew}</Badge>}
            <bdi>{finding.detail[locale]}</bdi>
          </p>
        )}
        <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          <span>
            <bdi>{t.focus.period(name[locale], comparedName?.[locale] ?? null)}</bdi>.
          </span>
          {lastRecord && <span>{t.focus.lastRecord(formatDay(lastRecord))}</span>}
          {briefing.period && (
            <span>{isComplete ? `${t.focus.why.complete}.` : `${t.focus.why.open}.`}</span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {wanted && (
          <Button
            data-control="finding"
            onClick={() => place.open(wanted, finding?.itemId ? { itemId: finding.itemId } : {})}
          >
            {t.focus.look}
            <Point icon={ArrowRight} />
          </Button>
        )}
        {compare && (
          <Button
            variant="outline"
            data-control="biggest"
            onClick={() => place.open("compare", { from: "briefing" })}
          >
            <Scale aria-hidden />
            {t.focus.compare.biggest}
          </Button>
        )}
      </div>
      <Why facts={facts} source={source} item={itemIn(focus, finding?.itemId ?? null)} />
    </section>
  );
}

export const GOAL_STATUS: Record<
  GoalProgress["status"],
  { tone: "safe" | "urgent" | "neutral"; icon: LucideIcon }
> = {
  reached: { tone: "safe", icon: CircleCheck },
  kept: { tone: "safe", icon: CircleCheck },
  on_pace: { tone: "safe", icon: Gauge },
  behind: { tone: "urgent", icon: Gauge },
  missed: { tone: "urgent", icon: TriangleAlert },
  exceeded: { tone: "urgent", icon: TriangleAlert },
  open: { tone: "neutral", icon: CircleDashed },
};

/** One part of the strip. It is never narrower than its figures need, and grows until the line is full. */
const CELL = "flex min-w-0 flex-[1_1_18rem] flex-col bg-card p-5";

/** What the sentence above rests on, in one strip: goals, rules, what is watched, and what matters. Each part opens what it is about. */
function Evidence({
  briefing,
  hasPriorities,
  place,
  onOpen,
}: {
  briefing: Made;
  /** Whether they have said which amounts matter. Without that, the others are only there as well. */
  hasPriorities: boolean;
  place: Place;
  onOpen: OnOpen;
}) {
  const { t, locale, formatNumber } = useI18n();
  const id = useId();
  const { goals, flags, watches } = briefing;
  // What a goal is about stands in the goal already.
  const inGoals = new Set(goals.map(({ facts }) => facts.measure.en));
  const metrics = briefing.metrics.filter(({ title }) => !inGoals.has(title.en));
  const hasOwn = goals.length + flags.length + watches.length > 0;
  const cells = metrics.map((metric, index) => (
    <Metric
      key={metric.next.id}
      metric={metric}
      comparedName={briefing.comparedName}
      isFirst={hasPriorities && index === 0 && metrics.length > 1 && goals.length === 0}
      isMain={index === 0 && goals.length === 0 && flags.length === 0}
      onOpen={onOpen}
    />
  ));
  // The last line is filled by what is on it, however many there are, so that no empty place is left.
  const strip = "flex flex-wrap gap-px overflow-hidden rounded-xl border bg-border";
  const isSplit = hasOwn && !hasPriorities && metrics.length > 0;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="heading-section">
        {hasOwn || hasPriorities ? t.focus.metrics : t.focus.alsoHere}
      </h3>
      <ul className={strip}>
        {goals.map((goal, index) => (
          <GoalCell
            key={goal.itemId}
            goal={goal}
            isMain={index === 0}
            onOpen={() => place.open("goal", { itemId: goal.itemId, from: "briefing" })}
          />
        ))}
        {flags.map((flag) => (
          <li key={flag.itemId} className={cn(CELL, "gap-2")}>
            <p className="text-sm font-medium text-muted-foreground">
              <bdi>{flag.title[locale]}</bdi>
            </p>
            <p className="figure">
              {formatNumber(flag.exceptions)}{" "}
              <span className="text-muted-foreground">
                {t.focus.exceptions.of(formatNumber(flag.known))}
              </span>
            </p>
            <p className="text-sm text-pretty text-muted-foreground">
              <bdi>{flag.text[locale]}</bdi>
            </p>
            <SinceFile change={flag.fileChange} />
            <More
              label={flag.title[locale]}
              control={`flag-${flag.itemId}`}
              onClick={() =>
                place.open("exceptions", {
                  from: "briefing",
                  ...(flag.itemId && { itemId: flag.itemId }),
                })
              }
            />
          </li>
        ))}
        {watches.map(({ itemId, title, text, fileChange, next }) => (
          <li key={itemId} className={cn(CELL, "gap-2")}>
            <p className="text-sm font-medium text-muted-foreground">
              <bdi>{title[locale]}</bdi>
            </p>
            <p className="figure wrap-anywhere">
              <bdi>{text[locale]}</bdi>
            </p>
            <SinceFile change={fileChange} />
            <More
              label={title[locale]}
              control={`watch-${itemId}`}
              onClick={() => onOpen({ id: next.id, text: next.text[locale] })}
            />
          </li>
        ))}
        {!isSplit && cells}
      </ul>
      {isSplit && (
        <>
          <h3 className="mt-3 heading-section">{t.focus.alsoHere}</h3>
          <ul className={strip}>{cells}</ul>
        </>
      )}
    </section>
  );
}

function More({
  label,
  control,
  onClick,
}: {
  label: string;
  control: string;
  onClick: () => void;
}) {
  const { t } = useI18n();
  return (
    <Button
      variant="link"
      size="inline"
      className="mt-auto w-fit pt-1"
      data-control={control}
      onClick={onClick}
    >
      {t.data.overview.closer}
      <span className="sr-only">: {plainText(label)}</span>
      <ArrowRight aria-hidden className="rtl:-scale-x-100" />
    </Button>
  );
}

/** A goal in the strip: a bar and the gap. Its own page has the rest. */
function GoalCell({
  goal,
  isMain,
  onOpen,
}: {
  goal: GoalProgress;
  isMain: boolean;
  onOpen: () => void;
}) {
  const { t, locale } = useI18n();
  const share = useShare();
  const { title, actual, target, reached, evenPace, status, text } = goal;
  const { tone, icon: Icon } = GOAL_STATUS[status];
  const isLimit = ["kept", "exceeded"].includes(status);
  const end = Math.max(sizeOf(actual), sizeOf(target)) || 1;
  const at = (size: number) => `${Math.max(0, Math.min(1, size / end)) * 100}%`;
  return (
    <li className="flex min-w-0 flex-[2_1_36rem] flex-col gap-2.5 bg-card p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="font-medium">
          <bdi>{title[locale]}</bdi>, <bdi>{goal.facts.periodName[locale]}</bdi>
        </p>
        <Badge tone={tone}>
          <Icon aria-hidden />
          {t.focus.status[status]}
        </Badge>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="heading-statement tabular-nums" {...(isMain && { style: MAIN_FIGURE })}>
          <FigureText figure={actual} />
        </span>
        <span className="text-muted-foreground">
          {t.focus
            .of("\u0001")
            .split("\u0001")
            .map((part, index) => (
              <span key={index}>
                {part}
                {index === 0 && <FigureText figure={target} />}
              </span>
            ))}
        </span>
        <span className="ms-auto text-lg font-semibold tabular-nums">{share(reached)}</span>
      </p>
      <div aria-hidden className="relative h-2.5 rounded-full bg-muted">
        <span
          className={cn(
            "absolute inset-y-0 start-0 rounded-full",
            tone === "safe" ? "bg-unit-3" : "bg-unit-1",
          )}
          style={{ width: at(sizeOf(actual)) }}
        />
        <span
          className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground"
          style={{ insetInlineStart: `calc(${at(sizeOf(target))} - 2px)` }}
        />
        {evenPace !== null && (
          <span
            className="absolute -inset-y-0.5 w-0.5 rounded-full bg-muted-foreground"
            style={{ insetInlineStart: at((evenPace / 100) * sizeOf(target)) }}
          />
        )}
      </div>
      <p className="max-w-prose text-pretty text-muted-foreground">
        <bdi>{text[locale]}</bdi>
      </p>
      <p className="sr-only">
        {isLimit ? t.focus.used(share(reached)) : t.focus.reached(share(reached))}
        {evenPace !== null && `. ${t.focus.pace(`${evenPace}%`)}`}
      </p>
      {evenPace !== null && (
        <p aria-hidden className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="h-3 w-0.5 rounded-full bg-muted-foreground" />
          {t.focus.pace(`${evenPace}%`)}
        </p>
      )}
      <SinceFile change={goal.fileChange} />
      <More label={title[locale]} control={`goal-${goal.itemId}`} onClick={onOpen} />
    </li>
  );
}

/** How far somebody is. The mark is where an even pace would be by now. */
export function Ring({
  percent,
  evenPace,
  isGood,
  children,
}: {
  percent: number;
  evenPace: number | null;
  isGood: boolean;
  children: ReactNode;
}) {
  const RADIUS = 52;
  const around = 2 * Math.PI * RADIUS;
  const part = Math.max(0, Math.min(100, percent)) / 100;
  return (
    <div className="relative grid size-36 place-items-center">
      <svg aria-hidden viewBox="0 0 120 120" className="absolute inset-0 size-full -rotate-90">
        <circle cx="60" cy="60" r={RADIUS} fill="none" strokeWidth="11" className="stroke-muted" />
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          strokeWidth="11"
          strokeLinecap="round"
          className={cn("focus-ring-fill", isGood ? "stroke-unit-3" : "stroke-unit-1")}
          strokeDasharray={`${part * around} ${around}`}
        />
        {evenPace !== null && (
          <line
            x1={60 + RADIUS - 9}
            x2={60 + RADIUS + 9}
            y1="60"
            y2="60"
            strokeWidth="2.5"
            className="stroke-foreground"
            transform={`rotate(${(evenPace / 100) * 360} 60 60)`}
          />
        )}
      </svg>
      <span className="relative">{children}</span>
    </div>
  );
}

function Metric({
  metric: { next, title, current, comparison },
  comparedName,
  isFirst,
  isMain,
  onOpen,
}: {
  metric: Made["metrics"][number];
  comparedName: Made["comparedName"];
  isFirst: boolean;
  isMain: boolean;
  onOpen: OnOpen;
}) {
  const { t, locale } = useI18n();
  const share = useShare();
  const change = comparison?.change.value ?? null;
  const isSame = change !== null && /^-?0(?:\.0+)?$/.test(change);
  const isMore = change !== null && !change.startsWith("-");
  const Icon = isSame ? Minus : isMore ? ArrowUpRight : ArrowDownRight;
  const good = comparison?.isGood ?? null;
  const percent = comparison?.changePercent ?? null;
  return (
    <li className={cn(CELL, "gap-1.5")}>
      <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
        <bdi>{title[locale]}</bdi>
        {isFirst && <Badge>{t.focus.first}</Badge>}
      </p>
      <p
        className={cn("wrap-anywhere", isMain ? "heading-statement" : "figure")}
        {...(isMain && { style: MAIN_FIGURE })}
      >
        <FigureText figure={current} />
      </p>
      {comparison ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span
            className={cn(
              "inline-flex items-center gap-1 font-semibold",
              good === true && "text-safe",
              good === false && "text-urgent",
            )}
          >
            <Icon aria-hidden className="size-4 rtl:-scale-x-100" />
            {isSame ? (
              t.focus.noChange
            ) : percent?.value != null ? (
              `\u200e${isMore ? "+" : "−"}${share({ ...percent, value: percent.value.replace("-", "") })}`
            ) : (
              <FigureText figure={comparison.change} />
            )}
          </span>
          <span className="text-muted-foreground">
            {t.focus
              .against("\u0001", comparedName?.[locale] ?? "")
              .split("\u0001")
              .map((part, place) => (
                <span key={place}>
                  {part}
                  {place === 0 && <FigureText figure={comparison.previous} />}
                </span>
              ))}
          </span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t.focus.nothingBefore}</p>
      )}
      <Open question={{ id: next.id, text: next.text[locale] }} onOpen={onOpen} />
    </li>
  );
}

const KINDS: Record<Made["observations"][number]["kind"], { icon: LucideIcon; look: string }> = {
  risk: { icon: TriangleAlert, look: "bg-urgent-surface text-urgent" },
  opportunity: { icon: TrendingUp, look: "bg-safe-surface text-safe" },
  fact: { icon: Info, look: "bg-muted text-foreground" },
};

/** The one thing that the first sentence does not say, why it is worth a look, and the two ways into it. */
function Closer({
  insight,
  place,
  onOpen,
}: {
  insight: NonNullable<Made["insight"]>;
  place: Place;
  onOpen: OnOpen;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const { tone, text, reason, view, itemId, next } = insight;
  const { icon: Icon, look } = KINDS[tone];
  return (
    <section
      aria-labelledby={id}
      className="flex flex-wrap items-start gap-x-5 gap-y-4 rounded-xl border border-primary/40 bg-subtle p-5 @lg:p-6"
    >
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-lg", look)}>
        <Icon aria-hidden className="size-5.5" />
        <span className="sr-only">{t.focus.kinds[tone]}</span>
      </span>
      <div className="flex min-w-0 flex-1 basis-72 flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <h3 id={id} className="text-sm font-medium text-muted-foreground">
            {t.focus.closer}
          </h3>
          <p className="max-w-prose text-lg font-semibold text-pretty">
            <bdi>{text[locale]}</bdi>
          </p>
          <p className="max-w-prose text-pretty text-muted-foreground">
            <bdi>{reason[locale]}</bdi>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {view !== "briefing" && (
            <Button
              variant="outline"
              data-control="closer"
              onClick={() => place.open(view, { from: "briefing", ...(itemId && { itemId }) })}
            >
              {t.focus.show}
              <ArrowRight aria-hidden className="rtl:-scale-x-100" />
            </Button>
          )}
          {next && (
            <Button
              variant="ghost"
              className="h-auto min-h-9 max-w-full py-1.5 text-start whitespace-normal"
              onClick={() => onOpen({ id: next.id, text: next.text[locale] })}
            >
              <bdi>{next.text[locale]}</bdi>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

function Attention({ briefing, onOpen }: { briefing: Made; onOpen: OnOpen }) {
  const { t, locale } = useI18n();
  const id = useId();
  if (briefing.observations.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h3 id={id} className="heading-section">
        {t.focus.attention}
      </h3>
      <ul className="border-b *:border-t">
        {briefing.observations.map(({ kind, text, next }, index) => {
          const { icon: Icon, look } = KINDS[kind];
          return (
            <li key={index} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-md", look)}>
                <Icon aria-hidden className="size-4.5" />
                <span className="sr-only">{t.focus.kinds[kind]}</span>
              </span>
              <p className="min-w-0 flex-1 basis-64 text-pretty">
                <bdi>{text[locale]}</bdi>
              </p>
              {next && (
                <Button
                  variant="outline"
                  className="max-sm:ms-13"
                  title={next.text[locale].replace(/[\u2066-\u2069]/g, "")}
                  onClick={() => onOpen({ id: next.id, text: next.text[locale] })}
                >
                  {t.focus.look}
                  <span className="sr-only">: {next.text[locale]}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Pictures({
  briefing,
  isTable,
  onOpen,
}: {
  briefing: Made;
  isTable: boolean;
  onOpen: OnOpen;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const { pictures } = briefing;
  if (pictures.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="heading-section">
        {t.focus.pictures}
      </h3>
      <ul
        className={cn(
          "grid gap-px overflow-hidden rounded-xl border bg-border",
          !isTable && "@2xl:grid-cols-2",
        )}
      >
        {pictures.map(({ id: key, title, question, answer, isFirstView }, index) => (
          <li
            key={key}
            className={cn(
              "@container flex min-w-0 flex-col gap-4 bg-card p-5",
              // The first one over the whole width, and the last if it would stand alone.
              !isTable &&
                (index === 0 || (pictures.length % 2 === 0 && index === pictures.length - 1)) &&
                "@2xl:col-span-2",
            )}
          >
            <h4 className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
              <bdi>{title[locale]}</bdi>
              {isFirstView && (
                <Badge>
                  <BookmarkCheck aria-hidden />
                  {t.focus.pinned}
                </Badge>
              )}
            </h4>
            {isTable ? (
              <ResultTable answer={answer} charted={null} />
            ) : (
              <Picture answer={answer} isNamed={false} />
            )}
            <Open question={{ id: key, text: question[locale] }} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Open({ question, onOpen }: { question: Question; onOpen: OnOpen }) {
  const { t } = useI18n();
  return (
    <Button
      variant="link"
      size="inline"
      className="mt-auto w-fit pt-1"
      onClick={() => onOpen(question)}
    >
      {t.data.overview.closer}
      <span className="sr-only">: {question.text}</span>
      <ArrowRight aria-hidden className="rtl:-scale-x-100" />
    </Button>
  );
}

function Next({ briefing, onOpen }: { briefing: Made; onOpen: OnOpen }) {
  const { t, locale } = useI18n();
  const id = useId();
  if (briefing.actions.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="heading-section">
        {t.focus.next}
      </h3>
      <ul className="flex flex-wrap gap-2">
        {briefing.actions.map(({ id: key, text }) => (
          <li key={key} className="max-w-full">
            <Button
              variant="outline"
              className="h-auto min-h-9 max-w-full py-1.5 text-start whitespace-normal"
              onClick={() => onOpen({ id: key, text: text[locale] })}
            >
              <bdi>{text[locale]}</bdi>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
