import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileUp, Info, LayoutDashboard, PlugZap } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { AnswerView } from "@/features/datasets/answer-view";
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
import { select } from "@/features/datasets/select";
import { SettleColumns } from "@/features/datasets/settle-columns";
import {
  useDataConversation,
  type DataConversation,
  type ShownAnswer,
} from "@/features/datasets/use-data-conversation";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
import { useI18n } from "@/i18n/i18n";
import type { DatasetDetail, DatasetDisplay, DatasetListResponse } from "@myside/contracts";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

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
  const conversation = useDataConversation(dataset.id);
  const { shown } = conversation;
  const suggestions = discovery.data?.questions ?? [];
  const panel =
    list.canAsk || suggestions.length > 0 ? (
      <DataPanel suggestions={suggestions} canAsk={list.canAsk} conversation={conversation} />
    ) : null;
  const turnId = shown?.turnId;

  const { title, version, source, recordCount, mine, shared } = dataset;
  return (
    <AppShell
      title={title}
      agent={panel}
      agentSheet={
        // A new answer closes the sheet, because it is behind it.
        panel && (
          <AgentSheet
            key={turnId}
            open={t.data.ask.open}
            description={list.canAsk ? t.data.ask.promise : t.data.ask.onlySuggestions}
          >
            {panel}
          </AgentSheet>
        )
      }
    >
      <Button asChild variant="link" size="inline" className="mb-3 w-fit">
        <Link to="/data">{t.data.home.back}</Link>
      </Button>
      <WorkspaceTitle>
        <bdi className="wrap-anywhere">{title}</bdi>
      </WorkspaceTitle>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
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
      {list.datasets.length > 1 && (
        <div className="mt-4 flex max-w-96 flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">
            {t.data.choose}
          </label>
          <select
            id={id}
            value={dataset.id}
            className={select}
            onChange={(event) => void navigate(`/data/${event.target.value}`)}
          >
            {list.datasets.map((one) => (
              <option key={one.id} value={one.id}>
                {one.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {!list.canAsk && (
        <div className="mt-6">
          <Notice icon={PlugZap} title={t.data.cannotAsk}>
            <p>{t.data.cannotAskHelp}</p>
          </Notice>
        </div>
      )}
      {discovery.data && (
        <SettleColumns
          key={version}
          dataset={discovery.data.dataset}
          toConfirm={discovery.data.toConfirm}
        />
      )}

      {shown ? (
        <Answer key={shown.turnId} shown={shown} version={version} conversation={conversation} />
      ) : discovery.data ? (
        <Overview insights={discovery.data.overview} onOpen={conversation.suggest} />
      ) : (
        <p role="status" className="mt-8 text-muted-foreground">
          {discovery.isError ? t.data.overview.failed : t.data.overview.loading}
        </p>
      )}

      <section aria-labelledby={`${id}-fields`} className="mt-8 flex flex-col gap-3">
        <h2 id={`${id}-fields`} className="text-lg font-semibold">
          {t.data.about}
        </h2>
        <DatasetFields title={title} fields={dataset.fields} />
      </section>
      {mine && (
        <section aria-labelledby={`${id}-manage`} className="mt-8 flex flex-col gap-3">
          <h2 id={`${id}-manage`} className="text-lg font-semibold">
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
                await navigate("/data");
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
    </AppShell>
  );
}

interface AnswerProps {
  shown: ShownAnswer;
  version: number;
  conversation: DataConversation;
}

/** The answer that the person looks at, in the way they like, and the way to keep it. */
function Answer({ shown, version, conversation }: AnswerProps) {
  const { t, formatNumber } = useI18n();
  const id = useId();
  const [display, setDisplay] = useState<DatasetDisplay | null>(null);
  const top = useRef<HTMLHeadingElement>(null);
  // A new answer is at the top of the page, wherever it was scrolled to. Nothing is returned, because newer browsers
  // answer with a promise, which React would call as if it were the clean-up.
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const { answer, displays } = shown;
  const usedVersion = answer.result.evidence.dataset.version;
  return (
    <section aria-labelledby={id} className="mt-8 flex flex-col gap-4">
      <Button variant="link" size="inline" className="w-fit" onClick={conversation.hide}>
        <LayoutDashboard aria-hidden />
        {t.data.overview.back}
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h2
          ref={top}
          id={id}
          className="min-w-0 flex-1 basis-72 text-xl font-semibold wrap-anywhere"
        >
          <bdi>{shown.question}</bdi>
        </h2>
        <DisplayChoice
          displays={displays}
          value={display ?? displays[0] ?? "table"}
          onChoose={setDisplay}
        />
      </div>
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
      <KeepView key={display} shown={shown} display={display ?? "auto"} />
    </section>
  );
}
