import type { OrderImportPreview } from "@myside/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  FileText,
  FolderOpen,
  Info,
  RefreshCw,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { DecisionBar } from "@/components/decision-bar";
import { StatePanel } from "@/components/state-panel";
import { Steps } from "@/components/steps";
import { Button, Point } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { WorkingLight } from "@/components/working-light";
import { canRetry, ExchangeFailure } from "@/features/exchange/exchange-failure";
import { ImportReview } from "@/features/exchange/import-review";
import { confirmImport, orderFilesQuery, previewImport } from "@/features/exchange/queries";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { ordersQuery } from "@/lib/queries";
import { ExchangePage } from "./exchange-page";

interface ChosenFile {
  id: string;
  name: string;
}

/** Choose a file, see what it would do, and only then add the orders. */
function useOrderImport() {
  const client = useQueryClient();
  const actionId = useActionId();
  const reading = useMutation({ mutationFn: ({ id }: ChosenFile) => previewImport(id) });
  const adding = useMutation({
    mutationFn: ({ file }: Extract<OrderImportPreview, { status: "ready" }>) => {
      const content = { fileId: file.id, version: file.version, checksum: file.checksum };
      return confirmImport({ actionId: actionId(content), ...content });
    },
    onSuccess: async ({ orders }) => {
      await client.cancelQueries({ queryKey: ordersQuery.queryKey });
      client.setQueryData(ordersQuery.queryKey, orders);
      await client.invalidateQueries({ queryKey: ["view"] });
    },
    onError: (error, { file }) => {
      // The person decides again, about what is there now.
      if (hasCode(error, "STALE_VERSION")) reading.mutate(file);
    },
  });
  return { reading, adding };
}

export function OrderImportPage() {
  const words = useI18n().t.exchange.importing;
  const { label, choose, check, added } = words.steps;
  const steps = useOrderImport();
  const { reading, adding } = steps;
  const isRead = reading.isSuccess || reading.isError;
  return (
    <ExchangePage
      title={words.title}
      note={
        <Steps
          label={label}
          steps={[choose, check, added]}
          now={adding.isSuccess ? 3 : adding.isPending ? 2 : isRead ? 1 : 0}
        />
      }
      isWorking={reading.isPending || adding.isPending}
    >
      <OrderImport {...steps} />
    </ExchangePage>
  );
}

function OrderImport({ reading, adding }: ReturnType<typeof useOrderImport>) {
  const { t, formatNumber } = useI18n();
  const words = t.exchange.importing;
  /** What has just been answered. Focus goes there, because what was pressed is gone. */
  const answer = useRef<HTMLDivElement>(null);
  const chosen = reading.variables;
  const preview = reading.data;
  const state = adding.isSuccess ? "added" : reading.status;
  useEffect(() => {
    if (state === "success" || state === "error" || state === "added") answer.current?.focus();
  }, [state]);

  if (!chosen || reading.isIdle) return <Files onChoose={(file) => reading.mutate(file)} />;
  if (reading.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="heading-section wrap-anywhere">
          {words.reading(`\u2068${chosen.name}\u2069`)}
        </p>
        <WorkingLight className="w-full max-w-xs" />
      </div>
    );
  }

  const another = () => {
    adding.reset();
    reading.reset();
  };
  const again = () => {
    adding.reset();
    reading.mutate(chosen);
  };
  if (adding.data) {
    return (
      <div ref={answer} role="status" tabIndex={-1} className="outline-none">
        <StatePanel
          tone="safe"
          icon={CircleCheck}
          title={words.done(t.exchange.orders(adding.data.added, formatNumber))}
          actions={
            <>
              <Button asChild>
                <Link to="/orders">{words.open}</Link>
              </Button>
              <Button variant="outline" onClick={another}>
                {words.another}
              </Button>
            </>
          }
        >
          <p>{words.doneHelp}</p>
        </StatePanel>
      </div>
    );
  }

  const canAdd = preview?.status === "ready" && preview.orders.length > 0;
  const isStale = hasCode(adding.error, "STALE_VERSION");
  return (
    <div ref={answer} tabIndex={-1} className="flex flex-col gap-5 outline-none">
      <h2 className="flex items-center gap-3 font-semibold wrap-anywhere">
        <FileText aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
        <bdi className="min-w-0">{chosen.name}</bdi>
      </h2>
      <div role="alert" className="empty:hidden">
        {reading.isError ? (
          <ExchangeFailure error={reading.error} />
        ) : (
          isStale && <Notice icon={Info} title={words.changed} />
        )}
      </div>
      {preview && <ImportReview preview={preview} />}
      <DecisionBar
        note={canAdd ? words.notYet : undefined}
        isWorking={adding.isPending}
        // Beside the button that has to be pressed again, however long the list is.
        message={
          <div role="alert" className="basis-full empty:hidden">
            {adding.isError &&
              !isStale &&
              (hasCode(adding.error, "PROVIDER_FORBIDDEN", "RATE_LIMITED", "NOT_FOUND") ? (
                <ExchangeFailure error={adding.error} />
              ) : (
                <Notice tone="error" icon={CircleAlert} title={words.notSaved} />
              ))}
          </div>
        }
      >
        {canAdd ? (
          <Button disabled={adding.isPending} onClick={() => adding.mutate(preview)}>
            {adding.isPending
              ? words.confirming
              : words.confirm(t.exchange.orders(preview.orders.length, formatNumber))}
            <Point icon={Check} />
          </Button>
        ) : (
          (preview ? preview.status !== "ready" : canRetry(reading.error)) && (
            <Button onClick={again}>
              {preview ? words.again : t.failure.retry}
              <Point icon={RefreshCw} />
            </Button>
          )
        )}
        <Button variant="outline" disabled={adding.isPending} onClick={another}>
          {words.another}
        </Button>
      </DecisionBar>
    </div>
  );
}

function Files({ onChoose }: { onChoose: (file: ChosenFile) => void }) {
  const { t, formatMoment } = useI18n();
  const words = t.exchange.importing;
  const query = useQuery(orderFilesQuery);
  const refresh = (
    <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
      <RefreshCw aria-hidden />
      {query.isFetching ? words.refreshing : words.refresh}
    </Button>
  );

  if (query.isPending) {
    return (
      <div>
        <p role="status" className="heading-section">
          {words.loading}
        </p>
        <div aria-hidden className="mt-4 divide-y border-y motion-safe:animate-pulse">
          {["w-40", "w-52", "w-32"].map((width) => (
            <div key={width} className="flex h-15 items-center gap-3.5">
              <div className="size-8 rounded-md bg-muted" />
              <div className={`h-3.5 rounded-sm bg-muted ${width}`} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-4">
        <div role="alert" className="w-full">
          <ExchangeFailure error={query.error} />
        </div>
        {refresh}
      </div>
    );
  }
  const { files, isPartial } = query.data;
  if (files.length === 0) {
    return (
      <div role="status">
        <StatePanel icon={FolderOpen} title={words.empty} actions={refresh}>
          <p>{words.emptyHelp}</p>
        </StatePanel>
      </div>
    );
  }
  return (
    <section aria-labelledby="order-files" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="order-files" className="heading-section">
            {words.choose}
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">{words.intro}</p>
        </div>
        {refresh}
      </div>
      <ul className="divide-y border-y">
        {files.map(({ id, name, modifiedAt }) => (
          <li key={id}>
            <button
              type="button"
              className="group focus-ring -mx-2.5 flex min-h-15 w-[calc(100%+1.25rem)] cursor-pointer items-center gap-3.5 rounded-md px-2.5 py-2.5 text-start -outline-offset-2! transition-colors hover:bg-subtle"
              onClick={() => onChoose({ id, name })}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-primary transition-colors group-hover:bg-strong group-hover:text-strong-foreground">
                <FileText aria-hidden className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <bdi className="block font-medium wrap-anywhere">{name}</bdi>
                <span className="block text-sm text-muted-foreground">
                  {words.changedAt(formatMoment(modifiedAt))}
                </span>
              </span>
              <ChevronRight
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground rtl:-scale-x-100"
              />
            </button>
          </li>
        ))}
      </ul>
      {isPartial && <p className="text-sm text-muted-foreground">{words.partial}</p>}
    </section>
  );
}
