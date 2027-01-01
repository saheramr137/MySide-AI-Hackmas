import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { FileUp, Info, LayoutDashboard, PlugZap, Table2 } from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, useState, type RefObject } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { PageBody, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SelectButton } from "@/components/ui/select-button";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { useAgentSheet } from "@/features/agent/use-agent-sheet";
import { AnswerView } from "@/features/datasets/answer-view";
import { AnswerWords } from "@/features/datasets/answer-words";
import { ConfirmDelete } from "@/features/datasets/confirm-delete";
import { DataPanel } from "@/features/datasets/data-panel";
import { DatasetFields } from "@/features/datasets/dataset-fields";
import { DisplayChoice } from "@/features/datasets/display-choice";
import { KeepView } from "@/features/datasets/keep-view";
import { Overview } from "@/features/datasets/overview";
import {
  datasetQuery,
  datasetsQuery,
  deleteDataset,
  discoveryQuery,
  savedViewsQuery,
} from "@/features/datasets/queries";
import { SettleColumns } from "@/features/datasets/settle-columns";
import {
  useDataConversation,
  type DataConversation,
  type ShownAnswer,
} from "@/features/datasets/use-data-conversation";
import { ListenButton, Spoken } from "@/features/speech/listen";
import { useListen } from "@/features/speech/use-listen";
import { Invite } from "@/features/focus/invite";
import { PersonalPage, shownFor } from "@/features/focus/personal-page";
import type { Trial } from "@/features/focus/proposal";
import { focusQuery } from "@/features/focus/queries";
import { usePlace, type Place, type Shown, type Subset } from "@/features/focus/use-place";
import { withViewTransition } from "@/lib/view-transition";
import { useI18n } from "@/i18n/i18n";
import {
  PreferredDisplaySchema,
  type DatasetDetail,
  type DatasetDisplay,
  type DatasetListResponse,
  type FocusResponse,
  type PreferredDisplay,
} from "@myside/contracts";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

/** What the page of a kept view hands over. It stays with this entry of the history, so also after a reload. */
const GoOnSchema = z.object({
  goOn: z.object({ viewId: z.string(), title: z.string(), display: PreferredDisplaySchema }),
});
/** What somebody has said on their first page, before this data was open. */
const SaySchema = z.object({ say: z.string() });

/** Any dataset that this person can open: a first look, answers to questions about it, and what it holds. */
export function DataPage() {
  const { t } = useI18n();
  const { datasetId = "" } = useParams();
  const list = useQuery(datasetsQuery);
  const detail = useQuery(datasetQuery(datasetId));
  if (!list.data || !detail.data) return <PendingPage text={t.data} queries={[list, detail]} />;
  // Another dataset is another conversation.
  return <Dataset key={detail.data.id} list={list.data} dataset={detail.data} />;
}

function Dataset({ list, dataset }: { list: DatasetListResponse; dataset: DatasetDetail }) {
  const { t, formatNumber } = useI18n();
  const id = useId();
  const navigate = useNavigate();
  const client = useQueryClient();
  const discovery = useQuery(discoveryQuery(dataset.id));
  const location = useLocation();
  const start = GoOnSchema.safeParse(location.state).data?.goOn ?? null;
  const place = usePlace();
  const focus = useQuery(focusQuery(dataset.id, place.now));
  /** Something that they only look at. It is nowhere but on this page. */
  const [trial, setTrial] = useState<Trial | null>(null);
  const own = trial?.focus ?? focus.data;
  const composition = own && shownFor(own, place);
  const conversation = useDataConversation(dataset.id, start, {
    view: composition && composition !== "standard" ? composition : undefined,
    situation: place.now ?? undefined,
    onFocus: (response) => {
      const { intent, about } = response;
      if (about === "saved") {
        withViewTransition(() => setTrial(null));
        void client.invalidateQueries({ queryKey: ["focus"] });
      }
      if (!intent) return;
      const { situation } = intent;
      if (situation !== undefined) {
        // First its page, and then the change, so that it is one movement.
        void client
          .prefetchQuery(focusQuery(dataset.id, situation))
          .then(() => place.open(null, {}, situation));
        return;
      }
      // "The records behind that" are those of what stands on the page.
      if (intent.view === "records" && own) {
        place.open("records", {
          from: composition ?? "briefing",
          subset: behind(own, place, composition),
        });
      } else if (intent.view !== composition || intent.whatIf !== null) {
        place.open(intent.view === own?.layout.view ? null : intent.view, {
          ...(composition && { from: composition }),
          ...(intent.whatIf !== null && { whatIf: intent.whatIf }),
        });
      }
    },
  });
  const { shown, turns } = conversation;
  /** The answers that have been read aloud on their own, or could have been. Going back to one is not a new answer. */
  const announced = useRef(new Set<number>());
  const last = turns.at(-1);
  const agentPlace = useAgentSheet(
    !last || last.reply.phase === "thinking"
      ? null
      : {
          id: last.id,
          // An answer is on the page, behind the sheet. So is everything that changes with what was remembered.
          isOnPage:
            last.reply.phase === "answered" &&
            (last.reply.response.kind === "answer" ||
              (last.reply.response.kind === "focus" && last.reply.response.intent !== undefined) ||
              (last.reply.response.kind === "focus_proposal" &&
                ["saved", "tried"].includes(
                  conversation.settled[last.reply.response.proposal.proposalId] ?? "",
                ))),
        },
  );
  const said = SaySchema.safeParse(location.state).data?.say;
  const begin = useEffectEvent(() => {
    if (said === undefined || turns.length > 0) return;
    // Once. A reload must not say it again.
    void navigate(".", { replace: true, state: null });
    agentPlace.setIsWanted(true);
    conversation.send(said);
  });
  useEffect(() => begin(), []);
  const starters = focus.data?.starters ?? [];
  const { briefing = null } = own ?? {};
  /** For somebody who has said what matters to them, questions about that, and about their target. */
  const suggestions = briefing
    ? [
        ...[briefing.insight, ...briefing.observations].flatMap((one) => one?.next ?? []),
        ...briefing.actions,
      ].filter((one, index, all) => all.findIndex(({ id: other }) => other === one.id) === index)
    : (discovery.data?.questions ?? []);
  const sayings = briefing
    ? [...(briefing.goals.length > 0 ? [t.focus.ask.goal] : []), t.focus.ask.attention]
    : [];
  const panel =
    list.canAsk || suggestions.length > 0 || starters.length > 0 ? (
      <DataPanel
        datasetId={dataset.id}
        canTell={starters.length > 0}
        sayings={sayings}
        suggestions={suggestions}
        canAsk={list.canAsk}
        conversation={conversation}
        known={focus.data?.items.length ?? 0}
        onTry={(tried) =>
          withViewTransition(() => {
            setTrial(tried);
            conversation.hide();
          })
        }
      />
    ) : null;

  const { title, version, source, recordCount, mine, shared } = dataset;
  return (
    <AppShell
      title={title}
      agent={panel}
      agentSheet={
        panel && (
          <AgentSheet
            place={agentPlace}
            open={t.data.ask.open}
            description={list.canAsk ? t.data.ask.promise : t.data.ask.onlySuggestions}
          >
            {panel}
          </AgentSheet>
        )
      }
      agentPlace={agentPlace}
      onAsk={list.canAsk || starters.length > 0 ? conversation.send : undefined}
    >
      <PageHeader
        title={<bdi>{title}</bdi>}
        back={{ to: "/data", label: t.data.home.back }}
        isWorking={conversation.isThinking || discovery.isPending}
        note={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge>
              {source === "example"
                ? t.data.example
                : mine
                  ? shared
                    ? t.data.owner.sharedWithTeam
                    : t.data.owner.onlyYou
                  : t.data.owner.sharedWithYou}
            </Badge>
            <span>{t.data.version(formatNumber(version))}</span>
            {recordCount !== null && <span>{t.data.records(formatNumber(recordCount))}</span>}
          </div>
        }
        actions={
          list.datasets.length > 1 && (
            <SelectButton
              icon={Table2}
              label={t.data.choose}
              value={dataset.id}
              options={list.datasets.map((one) => ({ value: one.id, label: one.title }))}
              onChoose={(chosen) => void navigate(`/data/${chosen}`)}
            />
          )
        }
      />
      <PageBody>
        <div className="flex flex-col gap-8">
          {/* Once the page is theirs, the agent says it beside them. */}
          {!list.canAsk && !shown && !briefing && (
            <Notice icon={PlugZap} title={t.data.cannotAsk}>
              <p>{t.data.cannotAskHelp}</p>
            </Notice>
          )}
          {/* The keys name what they count: a version and a turn can have the same number. */}
          {discovery.data && (
            <SettleColumns
              key={`columns-of-version-${version}`}
              dataset={discovery.data.dataset}
              toConfirm={discovery.data.toConfirm}
            />
          )}

          {shown ? (
            <Answer
              key={`answer-of-turn-${shown.turnId}`}
              shown={shown}
              version={version}
              conversation={conversation}
              announced={announced}
              // The first answer of a kept view looks as it did there.
              liked={shown.turnId === 1 && start ? start.display : "auto"}
            />
          ) : discovery.data && own ? (
            <div
              className={cn(
                trial &&
                  "rounded-xl ring-2 shadow-proposed ring-primary ring-offset-12 ring-offset-card",
              )}
            >
              <PersonalPage
                datasetId={dataset.id}
                source={title}
                focus={own}
                place={place}
                trial={trial}
                onTrialEnd={() => setTrial(null)}
                onOpen={conversation.suggest}
              >
                {!briefing && (
                  <Invite
                    datasetId={dataset.id}
                    focus={own}
                    onSay={conversation.send}
                    onTry={(tried) => withViewTransition(() => setTrial(tried))}
                  />
                )}
                <Overview insights={discovery.data.overview} onOpen={conversation.suggest} />
              </PersonalPage>
            </div>
          ) : discovery.data && focus.isError ? (
            <Overview insights={discovery.data.overview} onOpen={conversation.suggest} />
          ) : (
            <p
              role="status"
              // The overview is tall. With room kept for it, what follows does not jump when it comes.
              className={cn("text-muted-foreground", !discovery.isError && "min-h-svh")}
            >
              {discovery.isError ? t.data.overview.failed : t.data.overview.loading}
            </p>
          )}

          <section aria-labelledby={`${id}-fields`} className="flex flex-col gap-3">
            <h2 id={`${id}-fields`} className="heading-section">
              {t.data.about}
            </h2>
            <DatasetFields title={title} fields={dataset.fields} />
          </section>
          {mine && (
            <section aria-labelledby={`${id}-manage`} className="flex flex-col gap-3">
              <h2 id={`${id}-manage`} className="heading-section">
                {t.data.owner.title}
              </h2>
              <div className="flex flex-wrap items-start gap-3">
                {list.canImport && (
                  <Button asChild variant="outline">
                    <Link to="/data/import">
                      <FileUp aria-hidden />
                      {t.data.import}
                    </Link>
                  </Button>
                )}
                <ConfirmDelete
                  words={t.data.owner.remove}
                  onDelete={() => deleteDataset(dataset.id)}
                  onDeleted={async () => {
                    // At once: until this page is gone, it would ask for what has just been deleted.
                    await navigate("/data", { flushSync: true });
                    client.removeQueries({ queryKey: datasetQuery(dataset.id).queryKey });
                    await Promise.all([
                      client.invalidateQueries({ queryKey: datasetsQuery.queryKey }),
                      client.invalidateQueries({ queryKey: savedViewsQuery.queryKey }),
                    ]);
                  }}
                />
              </div>
            </section>
          )}
        </div>
      </PageBody>
    </AppShell>
  );
}

/** The records that the numbers on the page were calculated from. */
function behind(focus: FocusResponse, { place }: Place, shown: Shown | undefined): Subset {
  const { exceptions, goal, compare } = focus;
  const itemId = place.itemId ?? exceptions?.itemId;
  if (shown === "exceptions" && itemId) {
    return {
      ...{ kind: "exceptions", itemId, of: "exceptions" },
      ...(place.whatIf && { value: place.whatIf }),
    };
  }
  const facts = goal?.progress.facts ?? exceptions?.facts ?? compare?.facts;
  return { kind: "period", period: facts?.period ?? null };
}

interface AnswerProps {
  shown: ShownAnswer;
  version: number;
  conversation: DataConversation;
  announced: RefObject<Set<number>>;
  liked: PreferredDisplay;
}

/** The answer that the person looks at, in the way they like, and the way to keep it. */
function Answer({ shown, version, conversation, announced, liked }: AnswerProps) {
  const { t, locale, formatNumber } = useI18n();
  const id = useId();
  const [display, setDisplay] = useState<DatasetDisplay | null>(
    () => shown.displays.find((one) => one === liked) ?? null,
  );
  const top = useRef<HTMLHeadingElement>(null);
  // A new answer is at the top of the page, wherever it was scrolled to. Nothing is returned, because newer browsers
  // answer with a promise, which React would call as if it were the clean-up.
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const { answer, displays, turnId, conversationId, answerId } = shown;
  const listening = useListen({ kind: "answer", conversationId, answerId }, shown.language);
  const announce = useEffectEvent(() => {
    if (announced.current.has(turnId)) return;
    announced.current.add(turnId);
    // Silent, unless the person has switched it on.
    listening.start("automatic");
  });
  useEffect(() => {
    const soon = setTimeout(announce);
    return () => clearTimeout(soon);
  }, []);
  const usedVersion = answer.result.evidence.dataset.version;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <Button variant="link" size="inline" className="w-fit" onClick={conversation.hide}>
        <LayoutDashboard aria-hidden />
        {t.data.overview.back}
      </Button>
      <h2 ref={top} id={id} className="heading-lead scroll-mt-48 wrap-anywhere lg:scroll-mt-24">
        <bdi>{shown.question}</bdi>
      </h2>
      {/* On small screens the agent's sheet closes to show the answer, and on large ones the agent can be put away. */}
      {shown.situation && (
        <p className="text-sm text-pretty text-muted-foreground">
          <bdi>{shown.situation.text[locale]}</bdi>
        </p>
      )}
      <AnswerWords
        told={shown.told}
        language={shown.language}
        isShort
        className="max-w-prose lg:group-data-[agent=beside]/shell:hidden"
      />
      <div className="flex flex-wrap items-start gap-3">
        <DisplayChoice
          displays={displays}
          value={display ?? displays[0] ?? "table"}
          onChoose={setDisplay}
        />
        <div className="ms-auto flex flex-wrap items-start gap-3 max-sm:ms-0">
          <ListenButton listening={listening} />
          <KeepView key={display} shown={shown} display={display ?? "auto"} />
        </div>
      </div>
      <Spoken listening={listening} />
      <p role="status" className="sr-only">
        {t.data.answer.updated}
      </p>
      {usedVersion !== version && (
        <Notice
          icon={Info}
          title={`${t.data.newVersion} ${formatNumber(Math.max(usedVersion, version))}.`}
        />
      )}
      <AnswerView answer={answer} display={display ?? displays[0]} />
    </section>
  );
}
