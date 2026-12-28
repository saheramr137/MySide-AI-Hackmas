import { useQuery } from "@tanstack/react-query";
import { FileUp, Info, PlugZap } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { AnswerView } from "@/features/datasets/answer-view";
import type { DatasetDetail, DatasetListResponse } from "@myside/contracts";
import { DataPanel } from "@/features/datasets/data-panel";
import { DatasetFields } from "@/features/datasets/dataset-fields";
import { datasetQuery, datasetsQuery } from "@/features/datasets/queries";
import { select } from "@/features/datasets/select";
import { useDataConversation } from "@/features/datasets/use-data-conversation";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

/** Any dataset that this person can open: what it holds, and answers to questions about it. */
export function DataPage() {
  const { t } = useI18n();
  const { datasetId } = useParams();
  const list = useQuery(datasetsQuery);
  const id = datasetId ?? list.data?.datasets[0]?.id;
  const detail = useQuery({ ...datasetQuery(id ?? ""), enabled: id !== undefined });

  if (list.data && id === undefined) return <Empty list={list.data} />;
  if (!list.data || !detail.data) return <PendingPage text={t.data} queries={[list, detail]} />;
  // Another dataset is another conversation.
  return <Dataset key={detail.data.id} list={list.data} dataset={detail.data} />;
}

function ImportLink() {
  const { t } = useI18n();
  return (
    <Button asChild variant="outline">
      <Link to="/data/import">
        <FileUp aria-hidden />
        {t.data.import}
      </Link>
    </Button>
  );
}

function Empty({ list }: { list: DatasetListResponse }) {
  const { t } = useI18n();
  return (
    <AppShell title={t.data.label} agent={null} agentSheet={null}>
      <WorkspaceTitle>{t.data.label}</WorkspaceTitle>
      <div className="mt-8 flex flex-col items-start gap-4 rounded-xl border px-5 py-8">
        <div>
          <p className="text-lg font-semibold">{t.data.empty}</p>
          <p className="text-muted-foreground">{t.data.emptyHelp}</p>
        </div>
        {list.canImport && <ImportLink />}
      </div>
    </AppShell>
  );
}

function Dataset({ list, dataset }: { list: DatasetListResponse; dataset: DatasetDetail }) {
  const { t, formatNumber } = useI18n();
  const id = useId();
  const navigate = useNavigate();
  const conversation = useDataConversation(dataset.id);
  const { shown } = conversation;
  const panel = list.canAsk ? (
    <DataPanel datasetId={dataset.id} conversation={conversation} />
  ) : null;

  // A new answer is at the top of the page, wherever it was scrolled to.
  const top = useRef<HTMLHeadingElement>(null);
  const turnId = shown?.turnId;
  useEffect(() => {
    if (turnId !== undefined) top.current?.scrollIntoView?.({ block: "nearest" });
  }, [turnId]);

  const { title, version, source, recordCount } = dataset;
  return (
    <AppShell
      title={t.data.label}
      agent={panel}
      agentSheet={
        // A new answer closes the sheet, because it is behind it.
        panel && (
          <AgentSheet key={turnId} open={t.data.ask.open} description={t.data.ask.promise}>
            {panel}
          </AgentSheet>
        )
      }
    >
      <WorkspaceTitle>{t.data.label}</WorkspaceTitle>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">
            {t.data.choose}
          </label>
          <select
            id={id}
            value={dataset.id}
            className={`${select} max-w-96`}
            onChange={(event) => void navigate(`/data/${event.target.value}`)}
          >
            {list.datasets.map((one) => (
              <option key={one.id} value={one.id}>
                {one.title}
              </option>
            ))}
          </select>
        </div>
        {list.canImport && <ImportLink />}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <Badge>{source === "example" ? t.data.example : t.data.imported}</Badge>
        <span>{t.data.version(formatNumber(version))}</span>
        {recordCount !== null && <span>{t.data.records(formatNumber(recordCount))}</span>}
      </div>

      {!list.canAsk && (
        <div className="mt-6">
          <Notice icon={PlugZap} title={t.data.cannotAsk}>
            <p>{t.data.cannotAskHelp}</p>
          </Notice>
        </div>
      )}

      {shown && (
        <section aria-labelledby={`${id}-question`} className="mt-8 flex flex-col gap-4">
          <h2 ref={top} id={`${id}-question`} className="text-xl font-semibold wrap-anywhere">
            <bdi>{shown.question}</bdi>
          </h2>
          <p role="status" className="sr-only">
            {t.data.answer.updated}
          </p>
          {shown.answer.result.evidence.dataset.version > version && (
            <Notice
              icon={Info}
              title={`${t.data.newVersion} ${formatNumber(shown.answer.result.evidence.dataset.version)}.`}
            />
          )}
          <AnswerView answer={shown.answer} />
        </section>
      )}

      <section aria-labelledby={`${id}-fields`} className="mt-8 flex flex-col gap-3">
        <h2 id={`${id}-fields`} className="text-lg font-semibold">
          {t.data.about}
        </h2>
        <DatasetFields title={title} fields={dataset.fields} />
      </section>
    </AppShell>
  );
}
