import type { DatasetDisplay, OpenedView } from "@myside/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CircleAlert, FileQuestion, Info, ShieldAlert } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AnswerView } from "@/features/datasets/answer-view";
import { ConfirmDelete } from "@/features/datasets/confirm-delete";
import { DisplayChoice } from "@/features/datasets/display-choice";
import {
  changeView,
  removeView,
  savedViewQuery,
  savedViewsQuery,
} from "@/features/datasets/queries";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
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
      <WorkspaceTitle>{words.gone}</WorkspaceTitle>
      <Home />
    </AppShell>
  );
}

function Home() {
  const { t } = useI18n();
  return (
    <Button asChild variant="link" size="inline" className="w-fit">
      <Link to="/data">{t.data.home.back}</Link>
    </Button>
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

  return (
    <AppShell title={view.title} agent={null} agentSheet={null}>
      <div className="flex flex-col gap-6">
        <Home />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 flex-1 basis-72">
            <WorkspaceTitle>
              <bdi className="wrap-anywhere">{view.title}</bdi>
            </WorkspaceTitle>
            {view.datasetTitle !== null && (
              <p className="mt-1 text-muted-foreground">
                {words.from}{" "}
                <Button asChild variant="link" size="inline" className="whitespace-normal">
                  <Link to={`/data/${view.datasetId}`}>
                    <bdi>{view.datasetTitle}</bdi>
                  </Link>
                </Button>
              </p>
            )}
          </div>
          {opened.status === "ready" && (
            <DisplayChoice
              displays={opened.displays}
              value={display ?? opened.display}
              onChoose={(one) => {
                if (!changing.isPending) changing.mutate(one);
              }}
            />
          )}
        </div>
        {changing.isError && (
          <div role="alert">
            <Notice tone="error" icon={CircleAlert} title={words.notChanged} />
          </div>
        )}
        <Content opened={opened} display={display} />
        <ConfirmDelete
          words={words.remove}
          onDelete={() => removeView(view.id)}
          onDeleted={async () => {
            await navigate("/data");
            client.removeQueries({ queryKey: savedViewQuery(view.id).queryKey });
            await client.invalidateQueries({ queryKey: savedViewsQuery.queryKey });
          }}
        />
      </div>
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
        <Notice icon={ShieldAlert} title={words.notAvailable}>
          <p>{words.notAvailableHelp}</p>
        </Notice>
      );
    case "older_data":
      return (
        <Notice tone="urgent" icon={CalendarClock} title={words.olderData}>
          <p>{words.olderDataHelp}</p>
        </Notice>
      );
    case "fields_not_available":
      return (
        <Notice tone="urgent" icon={FileQuestion} title={words.fieldsGone}>
          <p>{opened.fields.map(isolate).join(", ")}</p>
          <p>{words.askAgain}</p>
        </Notice>
      );
    case "changed":
      return (
        <Notice tone="urgent" icon={FileQuestion} title={words.changed}>
          <ul>
            {opened.fields.map(({ name, change }) => (
              <li key={name}>{words.changes[change](isolate(name))}</li>
            ))}
          </ul>
          <p>{words.askAgain}</p>
        </Notice>
      );
  }
}
