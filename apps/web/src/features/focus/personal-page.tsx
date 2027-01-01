import type { FocusResponse } from "@myside/contracts";
import {
  Brain,
  CalendarCheck,
  Check,
  CircleAlert,
  Info,
  LayoutTemplate,
  Undo2,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { DecisionBar } from "@/components/decision-bar";
import { Badge } from "@/components/ui/badge";
import { Button, Point } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { withViewTransition } from "@/lib/view-transition";
import { BriefingScreen } from "./briefing";
import { ChangeView, VIEW_ICONS } from "./change-view";
import { Completeness, type Trial } from "./proposal";
import { useConfirmFocus, useKeepCoverage, useSeeFocus } from "./queries";
import type { Place, Shown } from "./use-place";
import { CompareScreen } from "./views/compare-screen";
import { ExceptionsScreen } from "./views/exceptions-screen";
import { GoalScreen } from "./views/goal-screen";
import { RecordsScreen } from "./views/records-screen";
import { TimelineScreen } from "./views/timeline-screen";

interface PersonalPageProps {
  datasetId: string;
  source: string;
  focus: FocusResponse;
  place: Place;
  trial: Trial | null;
  onTrialEnd: () => void;
  /** Runs a question of the briefing. */
  onOpen: (question: { id: string; text: string }) => void;
  /** What everybody sees, with the invitation for somebody who has not said anything yet. */
  children: ReactNode;
}

/** The composition that stands on the page: the one that was opened, the person's default, or what fits what they have said. */
export function shownFor({ layout }: FocusResponse, { view }: Pick<Place, "view">): Shown {
  const isPossible = (one: Shown | null) =>
    one === "standard" || layout.options.some((option) => option.view === one && option.isPossible);
  if (view !== null && isPossible(view)) return view;
  return layout.view ?? "standard";
}

/** One person's page about one dataset, in the composition that fits. */
export function PersonalPage(props: PersonalPageProps) {
  const { datasetId, source, focus, place, trial, onTrialEnd, onOpen, children } = props;
  const { t, locale } = useI18n();
  const words = t.focus.views;
  const { layout, briefing } = focus;
  const shown = shownFor(focus, place);
  const Icon = VIEW_ICONS[shown];
  const isOwn = shown === (layout.view ?? "standard");
  const from = place.place.from;
  const isOpened = place.view !== null && !isOwn;
  const reason = isOwn
    ? // What stands above says it already.
      focus.situation && !trial
      ? null
      : layout.because
    : shown === "standard"
      ? null
      : layout.options.find(({ view }) => view === shown)?.reason;
  const screen = { datasetId, source, focus, place };

  // What is new is called new until the person has been here.
  const see = useSeeFocus(datasetId);
  const isNews =
    !focus.isPreview &&
    focus.items.some(({ watch }) => watch?.state === "on" && watch.checkedVersion < focus.version);
  const noted = useRef(0);
  const note = useEffectEvent(() => {
    if (!isNews || noted.current === focus.version) return;
    noted.current = focus.version;
    see.mutate(focus.version);
  });
  useEffect(() => {
    const soon = setTimeout(() => note(), 1_500);
    return () => clearTimeout(soon);
  }, [focus.version, isNews]);

  return (
    <div className="flex flex-col gap-6">
      {focus.situation && !trial && (
        <ForNow situation={focus.situation} onEnd={() => place.open(null, {}, null)} />
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2
            id="view-title"
            tabIndex={-1}
            className="focus-ring flex w-fit items-center gap-2 rounded-sm font-semibold scroll-mt-48 lg:scroll-mt-24"
          >
            <Icon aria-hidden className="size-4.5 shrink-0 text-primary" />
            {shown === "standard" ? words.standard : words.names[shown]}
            {trial && <Badge tone="preview">{t.focus.trial.badge}</Badge>}
          </h2>
          {reason && (
            <p className="text-sm text-pretty text-muted-foreground">
              <bdi>{reason[locale]}</bdi>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isOpened && (
            <Button variant="ghost" onClick={() => (from ? place.back() : place.open(null))}>
              <Undo2 aria-hidden className="rtl:-scale-x-100" />
              {from && from in words.names
                ? words.backTo(words.names[from as keyof typeof words.names])
                : words.back}
            </Button>
          )}
          <ChangeView
            datasetId={datasetId}
            layout={layout}
            shown={shown}
            isTrial={trial !== null}
            onOpen={(view) => place.open(view, { from: shown })}
            onRestored={() => place.open(null)}
          />
        </div>
      </div>
      {place.view !== null && shown !== place.view && (
        <Missing
          text={
            layout.options.find(({ view }) => view === place.view)?.reason[locale] ??
            words.notPossible
          }
        />
      )}
      {place.view === null && layout.missing && <Missing text={layout.missing[locale]} />}
      {!trial && shown !== "standard" && focus.coverage.asks && (
        // Another period is another question.
        <AsksCoverage
          key={focus.coverage.asks.to}
          datasetId={datasetId}
          version={focus.version}
          question={focus.coverage.asks}
        />
      )}
      {shown === "briefing" && (
        <BriefingScreen focus={focus} source={source} place={place} onOpen={onOpen} />
      )}
      {shown === "goal" && <GoalScreen {...screen} />}
      {shown === "compare" && <CompareScreen {...screen} />}
      {shown === "exceptions" && <ExceptionsScreen {...screen} />}
      {shown === "timeline" && <TimelineScreen {...screen} />}
      {shown === "records" && <RecordsScreen {...screen} />}
      {shown === "standard" && children}
      {briefing && shown !== "standard" && !trial && <Shaped focus={focus} />}
      {trial && <TrialBar datasetId={datasetId} trial={trial} onEnd={onTrialEnd} />}
    </div>
  );
}

/** The page follows something that the person has told for a situation. It says which, and one click leads back to the usual. */
function ForNow({
  situation: { text },
  onEnd,
}: {
  situation: NonNullable<FocusResponse["situation"]>;
  onEnd: () => void;
}) {
  const { t, locale } = useI18n();
  const words = t.focus.situation;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-primary/40 bg-subtle p-4"
    >
      <Brain aria-hidden className="size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-semibold text-pretty">
          <bdi>{text[locale]}</bdi>
        </p>
        <p className="text-sm text-pretty text-muted-foreground">{words.forNow}</p>
      </div>
      <Button variant="outline" onClick={onEnd}>
        <Undo2 aria-hidden className="rtl:-scale-x-100" />
        {words.end}
      </Button>
    </div>
  );
}

const Missing = ({ text }: { text: string }) => <Notice icon={Info} title={<bdi>{text}</bdi>} />;

/** Something on the page waits for what only this person knows. */
function AsksCoverage({
  datasetId,
  version,
  question,
}: {
  datasetId: string;
  version: number;
  question: NonNullable<FocusResponse["coverage"]["asks"]>;
}) {
  const { t, formatDay } = useI18n();
  const keep = useKeepCoverage(datasetId);
  const words = t.focus.proposal.complete;
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-3 rounded-xl border p-4 [&_fieldset]:border-t-0 [&_fieldset]:pt-0">
      <CalendarCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 basis-72">
        <Completeness
          question={question}
          value={keep.variables?.isComplete}
          onChoose={(isComplete) => keep.mutate({ version, through: question.to, isComplete })}
        />
        {question.lastRecord < question.to && (
          <Button
            variant="link"
            size="inline"
            className="mt-1.5"
            disabled={keep.isPending}
            onClick={() => keep.mutate({ version, through: question.lastRecord, isComplete: true })}
          >
            {words.upTo(formatDay(question.lastRecord))}
          </Button>
        )}
        {keep.isError && (
          <p role="alert" className="mt-2 flex gap-1.5 text-sm text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t.focus.known.failed}
          </p>
        )}
      </div>
    </div>
  );
}

/** Why the page looks like this, in a line that leads to where everything can be changed. */
function Shaped({ focus }: { focus: FocusResponse }) {
  const { t, locale, formatNumber } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 border-t pt-5 text-sm">
      <Link
        to="/memory"
        className="focus-ring flex items-center gap-1.5 rounded-sm font-medium text-primary underline-offset-4 hover:underline max-lg:min-h-11"
      >
        <Brain aria-hidden className="size-4 shrink-0" />
        {t.focus.memory.link(formatNumber(focus.items.length))}
      </Link>
      {focus.items.map(({ id, text }) => (
        <span key={id} className="rounded-full bg-muted px-2.5 py-1">
          <bdi>{text[locale]}</bdi>
        </span>
      ))}
    </div>
  );
}

/** While something is only tried: what that means, and the two ways on. */
function TrialBar({
  datasetId,
  trial,
  onEnd,
}: {
  datasetId: string;
  trial: Trial;
  onEnd: () => void;
}) {
  const { t } = useI18n();
  const words = t.focus.trial;
  const confirm = useConfirmFocus(datasetId, onEnd);
  return (
    <DecisionBar
      note={words.note}
      isWorking={confirm.isPending}
      message={
        confirm.isError && (
          <p role="alert" className="basis-full px-1 text-sm">
            {hasCode(confirm.error, "STALE_VERSION", "NOT_FOUND")
              ? t.focus.proposal.gone
              : t.focus.proposal.failed}
          </p>
        )
      }
    >
      <p className="flex items-center gap-2 px-2 font-semibold">
        <LayoutTemplate aria-hidden className="size-4" />
        {words.title}
      </p>
      <Button disabled={confirm.isPending} onClick={() => confirm.mutate(trial.request)}>
        {words.keep}
        <Point icon={Check} />
      </Button>
      <Button
        variant="outline"
        disabled={confirm.isPending}
        onClick={() => withViewTransition(onEnd)}
      >
        {words.back}
      </Button>
    </DecisionBar>
  );
}
