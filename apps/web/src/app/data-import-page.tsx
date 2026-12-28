import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { ImportPreview } from "@myside/contracts";
import { FileDrop, type FileProblem } from "@/features/datasets/file-drop";
import { ImportReview, type Confirmed } from "@/features/datasets/import-review";
import { confirmImport, datasetsQuery, forgetImport, sendFile } from "@/features/datasets/queries";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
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
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <div>
          <WorkspaceTitle>{words.title}</WorkspaceTitle>
          <p className="mt-1 text-muted-foreground">{words.intro}</p>
        </div>
        {!list.data.canImport ? (
          <Notice icon={ShieldAlert} title={words.forbidden} />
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
            onConfirm={(confirmed) => saving.mutate({ importId: read.preview.importId, confirmed })}
            onCancel={() => {
              forgetImport(read.preview.importId);
              saving.reset();
              setRead(null);
            }}
          />
        ) : (
          <>
            <Notice icon={ShieldAlert} title={words.synthetic} />
            <FileDrop
              isReading={reading.isPending}
              problem={problem}
              onProblem={setProblem}
              onFile={(file) => {
                setProblem(null);
                reading.mutate(file);
              }}
            />
          </>
        )}
        <Button asChild variant="link" size="inline" className="w-fit">
          <Link to="/data">{words.cancel}</Link>
        </Button>
      </div>
    </AppShell>
  );
}
