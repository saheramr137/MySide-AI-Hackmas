import type { DatasetDisplay, OpenedView } from "@myside/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarClock,
  CircleAlert,
  FileQuestion,
  Info,
  ShieldAlert,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { PageBody, PageHeader } from "@/components/page-header";
import { StatePanel } from "@/components/state-panel";
import { Button, Point } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AnswerView } from "@/features/datasets/answer-view";
import { ConfirmDelete } from "@/features/datasets/confirm-delete";
import { DisplayChoice } from "@/features/datasets/display-choice";
import {
  changeView,
  datasetsQuery,
  removeView,
  savedViewQuery,
  savedViewsQuery,
} from "@/features/datasets/queries";
import { RenameView } from "@/features/datasets/rename-view";
import type { KeptStart } from "@/features/datasets/use-data-conversation";
import { ListenButton, Spoken } from "@/features/speech/listen";
import { useListen } from "@/features/speech/use-listen";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

/** A question that somebody has kept, answered again from the records of now. */
export function SavedViewPage() {
  const { t } = useI18n();
  const { viewId = "" } = useParams();
  const opened = useQuery(savedViewQuery(viewId));
  if (hasCode(opened.error, "NOT_FOUND")) return <Gone />;
  if (!opened.data) return <PendingPage text={t.data.views.pending} queries={[opened]} />;
  return <Opened key={viewId} opened={opened.data} />;
}

function Gone() {
  const { t } = useI18n();
  const words = t.data.views;
  return (
    <AppShell title={words.gone} agent={null} agentSheet={null}>
      <PageHeader title={words.pending.label} />
      <PageBody>
        <StatePanel
          icon={FileQuestion}
          title={words.gone}
          actions={
            <Button asChild>
              <Link to="/data">{t.data.home.back}</Link>
            </Button>
          }
        >
          <p>{t.data.missing.help}</p>
        </StatePanel>
      </PageBody>
    </AppShell>
  );
}

function Opened({ opened }: { opened: OpenedView }) {
  const { t } = useI18n();
  const words = t.data.views;
  const { view } = opened;
  const client = useQueryClient();
  const navigate = useNavigate();
  const changing = useMutation({
    mutationFn: (display: DatasetDisplay) =>
      changeView(view.id, { version: view.version, title: view.title, display }),
    // Also after a failure: somebody may have changed it in another tab.
    onSettled: () => client.invalidateQueries({ queryKey: savedViewsQuery.queryKey }),
  });
  const display = changing.isPending ? changing.variables : undefined;
  const canAsk = useQuery(datasetsQuery).data?.canAsk;
  const goOn: KeptStart = { viewId: view.id, title: view.title, display: view.display };
  const listening = useListen(
    opened.status === "ready"
      ? {
          ...{ kind: "view", viewId: view.id },
          datasetVersion: opened.answer.result.evidence.dataset.version,
        }
      : null,
  );

  return (
    <AppShell title={view.title} agent={null} agentSheet={null}>
      <PageHeader
        title={<bdi>{view.title}</bdi>}
        back={{ to: "/data", label: t.data.home.back }}
        isWorking={changing.isPending}
        note={
          view.datasetTitle !== null && (
            <>
              {words.from}{" "}
              <Button asChild variant="link" size="inline" className="whitespace-normal">
                <Link to={`/data/${view.datasetId}`}>
                  <bdi>{view.datasetTitle}</bdi>
                </Link>
              </Button>
            </>
          )
        }
        actions={
          opened.status === "ready" && (
            <>
              <DisplayChoice
                displays={opened.displays}
                value={display ?? opened.display}
                onChoose={(one) => {
                  if (!changing.isPending) changing.mutate(one);
                }}
              />
              <ListenButton listening={listening} />
              <Button asChild>
                <Link to={`/data/${view.datasetId}`} state={{ goOn }}>
                  {canAsk ? words.goOn : words.toData}
                  <Point icon={ArrowRight} />
                </Link>
              </Button>
            </>
          )
        }
      />
      <PageBody>
        <div className="flex flex-col gap-6">
          {changing.isError && (
            <div role="alert">
              <Notice tone="error" icon={CircleAlert} title={words.notChanged} />
            </div>
          )}
          <Spoken listening={listening} />
          <Content opened={opened} display={display} />
          <div className="flex flex-wrap items-start gap-3">
            <RenameView view={view} />
            <ConfirmDelete
              words={words.remove}
              onDelete={() => removeView(view.id)}
              onDeleted={async () => {
                // At once: until this page is gone, it would ask for what has just been removed.
                await navigate("/data", { flushSync: true });
                client.removeQueries({ queryKey: savedViewQuery(view.id).queryKey });
                await client.invalidateQueries({ queryKey: savedViewsQuery.queryKey });
              }}
            />
          </div>
        </div>
      </PageBody>
    </AppShell>
  );
}

function Content({ opened, display }: { opened: OpenedView; display: DatasetDisplay | undefined }) {
  const { t } = useI18n();
  const words = t.data.views;
  const isolate = (name: string) => `\u2068${name}\u2069`;
  switch (opened.status) {
    case "ready":
      return (
        <>
          <h2 className="sr-only">{t.data.answer.title}</h2>
          <p className="text-sm text-muted-foreground">{words.calculated}</p>
          {opened.notices.map((notice) => (
            <Notice
              key={notice}
              icon={notice === "fixed_days" ? CalendarClock : Info}
              title={words.notices[notice]}
            />
          ))}
          <AnswerView answer={opened.answer} display={display ?? opened.display} />
        </>
      );
    case "not_available":
      return (
        <StatePanel icon={ShieldAlert} title={words.notAvailable}>
          <p>{words.notAvailableHelp}</p>
        </StatePanel>
      );
    case "older_data":
      return (
        <StatePanel tone="urgent" icon={CalendarClock} title={words.olderData}>
          <p>{words.olderDataHelp}</p>
        </StatePanel>
      );
    case "fields_not_available":
      return (
        <StatePanel
          tone="urgent"
          icon={FileQuestion}
          title={words.fieldsGone}
          actions={<AskAgain datasetId={opened.view.datasetId} />}
        >
          <p className="font-medium text-foreground">{opened.fields.map(isolate).join(", ")}</p>
          <p>{words.askAgain}</p>
        </StatePanel>
      );
    case "changed":
      return (
        <StatePanel
          tone="urgent"
          icon={FileQuestion}
          title={words.changed}
          actions={<AskAgain datasetId={opened.view.datasetId} />}
        >
          <ul className="font-medium text-foreground">
            {opened.fields.map(({ name, change }) => (
              <li key={name}>{words.changes[change](isolate(name))}</li>
            ))}
          </ul>
          <p>{words.askAgain}</p>
        </StatePanel>
      );
  }
}

/** The way to where the question can be asked again. */
function AskAgain({ datasetId }: { datasetId: string }) {
  const { t } = useI18n();
  return (
    <Button asChild>
      <Link to={`/data/${datasetId}`}>
        {t.data.views.toData}
        <Point icon={ArrowRight} />
      </Link>
    </Button>
  );
}
