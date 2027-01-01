import type { GoalProgress, GoalView } from "@myside/contracts";
import { cn } from "cn";
import { ChevronRight, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { FigureText, GroupText } from "@/features/datasets/figure";
import { DESKTOP, useMedia } from "@/hooks/use-media";
import { useI18n } from "@/i18n/i18n";
import { sizeOf, useShare } from "../figures";
import { GOAL_STATUS } from "../briefing";
import { useChangeFocus, useExplore } from "../queries";
import { Why } from "../why";
import {
  Arriving,
  itemIn,
  MAIN_FIGURE,
  Part,
  seriesOf,
  SinceFile,
  SincePeriod,
  type ScreenProps,
} from "./shared";
import { TryAmount } from "./try-amount";

const isBelow = (status: GoalProgress["status"]) =>
  ["missed", "open", "behind", "on_pace"].includes(status);

/** How far one goal is, what each part has brought to it, and what another target would mean. */
export function GoalScreen({ datasetId, source, focus, place }: ScreenProps) {
  const { t } = useI18n();
  const words = t.focus.goal;
  const isDesktop = useMedia(DESKTOP);
  const { whatIf = null, itemId } = place.place;
  const wanted = itemId ?? focus.goal?.progress.itemId ?? "";
  const isOther = wanted !== focus.goal?.progress.itemId;
  const explored = useExplore(
    datasetId,
    focus.version,
    isOther || whatIf !== null
      ? { view: "goal", itemId: wanted, ...(whatIf !== null && { target: whatIf }) }
      : null,
  );
  const isTrying = whatIf !== null;
  const view: GoalView | null =
    (isOther || isTrying ? explored.data?.goal : focus.goal) ?? focus.goal;
  const change = useChangeFocus(wanted);
  if (!view) return null;
  const { progress, by, contributors, remainder, savedTarget } = view;
  const item = itemIn(focus, progress.itemId);
  const content = item?.content.kind === "goal" ? item.content : null;
  const isLimit = content?.isLimit ?? false;
  const { period } = progress.facts;
  const records = (label?: string | boolean | null) =>
    place.open("records", {
      from: "goal",
      subset:
        label === undefined || by === null
          ? { kind: "period", period }
          : { kind: "group", by, label, period },
    });
  const control = content && (
    <TryAmount
      // Another goal begins with its own target.
      key={progress.itemId}
      title={isLimit ? words.whatIfLimit : words.whatIf}
      help={words.help}
      label={words.amount}
      unit={progress.target.unit}
      saved={content.target}
      value={whatIf}
      most={Math.max(Number(content.target), sizeOf(progress.actual), Number(whatIf ?? 0)) * 2}
      onTry={(amount) => place.note({ whatIf: amount })}
      saveLabel={isLimit ? words.saveLimit : words.save}
      isSaving={change.isPending}
      hasFailed={change.isError}
      onSave={(target) =>
        item &&
        change.mutate(
          { version: item.version, content: { ...content, target } },
          { onSuccess: () => place.note({ whatIf: null }) },
        )
      }
    >
      {isTrying && !explored.isPlaceholderData && <Outcome progress={progress} />}
    </TryAmount>
  );
  return (
    <div className="@container flex flex-col gap-8">
      <div className="grid gap-x-10 gap-y-8 @3xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Status progress={progress} isTrying={isTrying} />
          <Gauge progress={progress} saved={savedTarget ? sizeOf(savedTarget) : null}>
            <SincePeriod
              name={progress.comparison?.name ?? null}
              change={progress.comparison?.change ?? null}
              percent={progress.comparison?.changePercent ?? null}
              isGood={goodness(progress, isLimit)}
            />
            <SinceFile change={progress.fileChange} />
          </Gauge>
        </div>
        {control &&
          (isDesktop ? (
            <div className="h-fit rounded-xl border p-5">{control}</div>
          ) : (
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" className="w-fit" data-control="what-if">
                  <SlidersHorizontal aria-hidden />
                  {words.open}
                </Button>
              </SheetTrigger>
              <SheetContent
                side="bottom"
                closeLabel={t.agent.close}
                className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>{words.open}</SheetTitle>
                  <SheetDescription>{words.help}</SheetDescription>
                </SheetHeader>
                <div className="p-5">{control}</div>
              </SheetContent>
            </Sheet>
          ))}
      </div>
      {(isOther || isTrying) && <Arriving query={explored} />}
      {by !== null && contributors.length > 0 ? (
        <Part title={words.contributors(`\u2068${by}\u2069`)}>
          <Stack view={view} />
          <ul className="border-b *:border-t">
            {contributors.map(({ label, value, share }, index) => (
              <li key={String(label)}>
                <button
                  type="button"
                  data-control={`part-${index}`}
                  onClick={() => records(label)}
                  className="group focus-ring -mx-2.5 flex min-h-12 w-[calc(100%+1.25rem)] cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-start transition-colors hover:bg-subtle"
                >
                  <span aria-hidden className={cn("size-3 shrink-0 rounded-sm", seriesOf(index))} />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <GroupText value={label} />
                  </span>
                  <span className="font-semibold">
                    <FigureText figure={value} />
                  </span>
                  <Share figure={share} />
                  <ChevronRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100"
                  />
                  <span className="sr-only">. {t.focus.timeline.records}</span>
                </button>
              </li>
            ))}
            {remainder && (
              <li className="flex min-h-12 items-center gap-3 py-2 pe-7">
                <span aria-hidden className="size-3 shrink-0 rounded-sm bg-input" />
                <span className="min-w-0 flex-1 text-muted-foreground">{words.rest}</span>
                <FigureText figure={remainder} />
              </li>
            )}
          </ul>
        </Part>
      ) : (
        <p className="text-muted-foreground">{words.noDivision}</p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <Why facts={progress.facts} source={source} item={item} />
        <Button variant="outline" data-control="goal-records" onClick={() => records()}>
          {words.records}
        </Button>
      </div>
    </div>
  );
}

const goodness = ({ comparison }: GoalProgress, isLimit: boolean): boolean | null => {
  const change = comparison?.change.value;
  if (!change || /^-?0(?:\.0+)?$/.test(change)) return null;
  return change.startsWith("-") === isLimit;
};

function Share({ figure }: { figure: GoalView["contributors"][number]["share"] }) {
  const share = useShare();
  return (
    <span className="w-14 shrink-0 text-end text-sm text-muted-foreground tabular-nums">
      {figure ? share(figure) : ""}
    </span>
  );
}

function Status({ progress, isTrying }: { progress: GoalProgress; isTrying: boolean }) {
  const { t, locale } = useI18n();
  const { tone, icon: Icon } = GOAL_STATUS[progress.status];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <h3 className="heading-lead">
        <bdi>{progress.title[locale]}</bdi>, <bdi>{progress.facts.periodName[locale]}</bdi>
      </h3>
      <Badge tone={tone}>
        <Icon aria-hidden />
        {t.focus.status[progress.status]}
      </Badge>
      {isTrying && <Badge tone="preview">{t.focus.trial.badge}</Badge>}
    </div>
  );
}

/** The outcome of what is tried, beside the control, so that nobody has to look for it. */
function Outcome({ progress }: { progress: GoalProgress }) {
  const { t, locale } = useI18n();
  const share = useShare();
  return (
    <p className="rounded-lg bg-proposed p-3 text-pretty">
      <span className="font-semibold">{t.focus.reached(share(progress.reached))}</span>.{" "}
      <bdi>{progress.text[locale]}</bdi>
    </p>
  );
}

const SWEEP = 250;
const RADIUS = 84;
const AROUND = 2 * Math.PI * RADIUS;
/** A large arc. Its end is the target, or what was reached if that is more. Another target that is tried has a mark of its own. */
function Gauge({
  progress,
  saved,
  children,
}: {
  progress: GoalProgress;
  saved: number | null;
  children: ReactNode;
}) {
  const { t, locale } = useI18n();
  const share = useShare();
  const { actual, target, apart, status, evenPace } = progress;
  const tone = GOAL_STATUS[status].tone;
  const [now, wanted] = [sizeOf(actual), sizeOf(target)];
  const end = Math.max(wanted, now, saved ?? 0) || 1;
  const filled = Math.max(0, Math.min(1, now / end));
  const begin = 90 + (360 - SWEEP) / 2;
  const mark = (at: number, className: string, key: string) => (
    <line
      key={key}
      x1={100 + RADIUS - 11}
      x2={100 + RADIUS + 11}
      y1="100"
      y2="100"
      strokeWidth="3"
      className={className}
      transform={`rotate(${begin + Math.min(1, Math.max(0, at / end)) * SWEEP} 100 100)`}
    />
  );
  const far = isBelow(status)
    ? t.focus.goal.left
    : status === "kept"
      ? t.focus.goal.under
      : status === "exceeded"
        ? t.focus.goal.over
        : t.focus.goal.above;
  return (
    <div className="grid items-center gap-x-8 gap-y-2 @md:grid-cols-[auto_1fr]">
      <div className="relative mx-auto -mb-7 grid size-56 place-items-center @md:mx-0 @2xl:size-64">
        <svg aria-hidden viewBox="0 0 200 200" className="absolute inset-0 size-full">
          <g fill="none" strokeWidth="15" strokeLinecap="round">
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              className="stroke-muted"
              strokeDasharray={`${(SWEEP / 360) * AROUND} ${AROUND}`}
              transform={`rotate(${begin} 100 100)`}
            />
            {filled > 0 && (
              <circle
                cx="100"
                cy="100"
                r={RADIUS}
                className={cn(
                  "transition-[stroke-dasharray] duration-500 ease-out motion-reduce:transition-none",
                  tone === "safe" ? "stroke-unit-3" : "stroke-unit-1",
                )}
                strokeDasharray={`${filled * (SWEEP / 360) * AROUND} ${AROUND}`}
                transform={`rotate(${begin} 100 100)`}
              />
            )}
          </g>
          {evenPace !== null && mark((evenPace / 100) * wanted, "stroke-muted-foreground", "pace")}
          {saved !== null && saved !== wanted && mark(saved, "stroke-input", "saved")}
          {mark(wanted, saved === null ? "stroke-foreground" : "stroke-primary", "target")}
        </svg>
        <p className="relative flex flex-col items-center text-center">
          <span className="heading-statement tabular-nums" style={MAIN_FIGURE}>
            {share(progress.reached)}
          </span>
          <span className="max-w-32 text-sm text-muted-foreground">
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
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <dl className="flex flex-wrap gap-x-10 gap-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">{t.focus.goal.actual}</dt>
            <dd className="figure">
              <FigureText figure={actual} />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{far}</dt>
            <dd className={cn("figure", tone === "urgent" && "text-urgent")}>
              <FigureText figure={apart} />
            </dd>
          </div>
        </dl>
        {/* What an even pace would take says more than the two amounts above. Nothing else does. */}
        {evenPace !== null && (
          <p className="max-w-prose text-pretty text-muted-foreground">
            <bdi>{progress.text[locale]}</bdi>
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

/** The parts in one line, up to the target. What is missing has an edge and no colour. Not drawn where something is below zero. */
function Stack({ view }: { view: GoalView }) {
  const { t, locale } = useI18n();
  const { progress, contributors, remainder } = view;
  const isDrawable =
    contributors.every(({ share }) => share !== null) && sizeOf(progress.actual) > 0;
  if (!isDrawable) return null;
  const end = Math.max(sizeOf(progress.target), sizeOf(progress.actual));
  const width = (size: number) => ({ width: `${(size / end) * 100}%` });
  const gap = end - sizeOf(progress.actual);
  return (
    <div
      role="img"
      aria-label={t.focus.goal.bar(progress.facts.measure[locale].replace(/[\u2066-\u2069]/g, ""))}
      className="flex h-9 w-full gap-0.5 overflow-clip rounded-lg"
    >
      {contributors.map(({ label, value }, index) => (
        <span
          key={String(label)}
          className={cn(
            "h-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
            seriesOf(index),
          )}
          style={width(sizeOf(value))}
        />
      ))}
      {remainder && <span className="h-full bg-input" style={width(sizeOf(remainder))} />}
      {gap > 0 && (
        <span
          className="h-full rounded-e-lg border border-dashed border-input"
          style={width(gap)}
        />
      )}
    </div>
  );
}
