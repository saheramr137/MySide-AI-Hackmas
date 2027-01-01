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
import { useI18n } from "@/i18n/i18n";
import {
  PreferredDisplaySchema,
  type DatasetDetail,
  type DatasetDisplay,
  type DatasetListResponse,
  type PreferredDisplay,
} from "@myside/contracts";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

/** What the page of a kept view hands over. It stays with this entry of the history, so also after a reload. */
const GoOnSchema = z.object({
  goOn: z.object({ viewId: z.string(), title: z.string(), display: PreferredDisplaySchema }),
});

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
  const conversation = useDataConversation(dataset.id, start);
  const { shown, turns } = conversation;
  /** The answers that have been read aloud on their own, or could have been. Going back to one is not a new answer. */
  const announced = useRef(new Set<number>());
  const last = turns.at(-1);
  const place = useAgentSheet(
    !last || last.reply.phase === "thinking"
      ? null
      : {
          id: last.id,
          // An answer is on the page, behind the sheet.
          isOnPage: last.reply.phase === "answered" && last.reply.response.kind === "answer",
        },
  );
  const suggestions = discovery.data?.questions ?? [];
  const panel =
    list.canAsk || suggestions.length > 0 ? (
      <DataPanel suggestions={suggestions} canAsk={list.canAsk} conversation={conversation} />
    ) : null;

  const { title, version, source, recordCount, mine, shared } = dataset;
  return (
    <AppShell
      title={title}
      agent={panel}
      agentSheet={
        panel && (
          <AgentSheet
            place={place}
            open={t.data.ask.open}
            description={list.canAsk ? t.data.ask.promise : t.data.ask.onlySuggestions}
          >
            {panel}
          </AgentSheet>
        )
      }
      agentPlace={place}
      onAsk={list.canAsk ? conversation.send : undefined}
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
          {!list.canAsk && !shown && (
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
          ) : discovery.data ? (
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

interface AnswerProps {
  shown: ShownAnswer;
  version: number;
  conversation: DataConversation;
  announced: RefObject<Set<number>>;
  liked: PreferredDisplay;
}

/** The answer that the person looks at, in the way they like, and the way to keep it. */
function Answer({ shown, version, conversation, announced, liked }: AnswerProps) {
  const { t, formatNumber } = useI18n();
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
