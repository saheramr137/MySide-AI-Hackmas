import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, ShieldAlert } from "lucide-react";
import { cn } from "cn";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { PageBody, PageHeader } from "@/components/page-header";
import { StatePanel } from "@/components/state-panel";
import { Steps } from "@/components/steps";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { ImportPreview } from "@myside/contracts";
import { FileDrop, type FileProblem } from "@/features/datasets/file-drop";
import { ImportReview, type Confirmed } from "@/features/datasets/import-review";
import { confirmImport, datasetsQuery, forgetImport, sendFile } from "@/features/datasets/queries";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

interface Read {
  preview: Extract<ImportPreview, { status: "ready" }>;
  title: string;
}

/** From a file to a dataset: choose it, check what is in it, and only then save it. */
export function DataImportPage() {
  const { t } = useI18n();
  const words = t.data.importing;
  const navigate = useNavigate();
  const client = useQueryClient();
  const list = useQuery(datasetsQuery);
  const [read, setRead] = useState<Read | null>(null);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  /** One for each thing that the person decided, so that pressing twice saves it once. */
  const action = useRef({ about: "", id: "" });

  const reading = useMutation({
    mutationFn: sendFile,
    onSuccess: (preview, file) => {
      if (preview.status === "refused") setProblem(preview);
      else setRead({ preview, title: (file as File).name.replace(/\.csv$/i, "").slice(0, 80) });
    },
    onError: () => setProblem({ reason: "failed", line: null }),
  });
  const saving = useMutation({
    mutationFn: ({ importId, confirmed }: { importId: string; confirmed: Confirmed }) => {
      const about = JSON.stringify([importId, confirmed]);
      if (action.current.about !== about) action.current = { about, id: crypto.randomUUID() };
      return confirmImport(importId, { ...confirmed, actionId: action.current.id });
    },
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({ queryKey: datasetsQuery.queryKey });
      await navigate(`/data/${id}`);
    },
    onError: (error) => {
      if (hasCode(error, "STALE_VERSION")) void list.refetch();
    },
  });

  if (!list.data) return <PendingPage text={t.data} queries={[list]} />;
  const { error } = saving;
  return (
    <AppShell title={words.title} agent={null} agentSheet={null}>
      <PageHeader
        title={words.title}
        back={{ to: "/data", label: t.data.home.back }}
        note={
          list.data.canImport && (
            <Steps
              label={words.steps.label}
              steps={[words.steps.choose, words.steps.check, words.steps.saved]}
              now={saving.isPending ? 2 : read ? 1 : 0}
            />
          )
        }
        isWorking={reading.isPending || saving.isPending}
      />
      <PageBody>
        <div className={cn("flex flex-col gap-6", read ? "max-w-6xl" : "max-w-3xl")}>
          {!list.data.canImport ? (
            <StatePanel icon={Lock} title={words.forbidden} />
          ) : read ? (
            <ImportReview
              key={read.preview.importId}
              preview={read.preview}
              suggestedTitle={read.title}
              existing={list.data.datasets.filter(({ source }) => source === "import")}
              isSaving={saving.isPending}
              problem={
                !error
                  ? null
                  : hasCode(error, "STALE_VERSION")
                    ? words.changed
                    : hasCode(error, "PREVIEW_EXPIRED", "NOT_FOUND")
                      ? words.expired
                      : words.notSaved
              }
              onConfirm={(confirmed) =>
                saving.mutate({ importId: read.preview.importId, confirmed })
              }
              onCancel={() => {
                forgetImport(read.preview.importId);
                saving.reset();
                setRead(null);
              }}
            />
          ) : (
            <>
              <p className="heading-section text-pretty">{words.intro}</p>
              <FileDrop
                isReading={reading.isPending}
                problem={problem}
                onProblem={setProblem}
                onFile={(file) => {
                  setProblem(null);
                  reading.mutate(file);
                }}
              />
              <Notice icon={ShieldAlert} title={words.synthetic} />
            </>
          )}
          <Button asChild variant="link" size="inline" className="w-fit">
            <Link to="/data">{words.cancel}</Link>
          </Button>
        </div>
      </PageBody>
    </AppShell>
  );
}
