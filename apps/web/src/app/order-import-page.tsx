import type { OrderImportPreview } from "@myside/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, FileText, FolderOpen, Info, RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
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

export function OrderImportPage() {
  const { title, intro } = useI18n().t.exchange.importing;
  return (
    <ExchangePage title={title} intro={intro}>
      <OrderImport />
    </ExchangePage>
  );
}

/** Choose a file, see what it would do, and only then add the orders. */
function OrderImport() {
  const { t, formatNumber } = useI18n();
  const words = t.exchange.importing;
  const client = useQueryClient();
  const actionId = useActionId();
  /** What has just been answered. Focus goes there, because what was pressed is gone. */
  const answer = useRef<HTMLDivElement>(null);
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

  const chosen = reading.variables;
  const preview = reading.data;
  const state = adding.isSuccess ? "added" : reading.status;
  useEffect(() => {
    if (state === "success" || state === "error" || state === "added") answer.current?.focus();
  }, [state]);

  if (!chosen || reading.isIdle) return <Files onChoose={(file) => reading.mutate(file)} />;
  if (reading.isPending) {
    return (
      <p role="status" className="text-muted-foreground wrap-anywhere">
        {words.reading(`\u2068${chosen.name}\u2069`)}
      </p>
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
      <div ref={answer} tabIndex={-1} className="flex flex-col items-start gap-4 outline-none">
        <div role="status" className="w-full">
          <Notice
            tone="safe"
            icon={CircleCheck}
            title={words.done(t.exchange.orders(adding.data.added, formatNumber))}
          >
            <p>{words.doneHelp}</p>
          </Notice>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/orders">{words.open}</Link>
          </Button>
          <Button variant="outline" onClick={another}>
            {words.another}
          </Button>
        </div>
      </div>
    );
  }

  const canAdd = preview?.status === "ready" && preview.orders.length > 0;
  const isStale = hasCode(adding.error, "STALE_VERSION");
  return (
    <div ref={answer} tabIndex={-1} className="flex flex-col gap-5 outline-none">
      <h2 className="flex items-start gap-2 text-lg font-semibold wrap-anywhere">
        <FileText aria-hidden className="mt-1 size-5 shrink-0 text-muted-foreground" />
        <bdi>{chosen.name}</bdi>
      </h2>
      <div role="alert" className="empty:hidden">
        {reading.isError ? (
          <ExchangeFailure error={reading.error} />
        ) : isStale ? (
          <Notice icon={Info} title={words.changed} />
        ) : (
          adding.isError &&
          (hasCode(adding.error, "PROVIDER_FORBIDDEN", "RATE_LIMITED", "NOT_FOUND") ? (
            <ExchangeFailure error={adding.error} />
          ) : (
            <Notice tone="error" icon={CircleAlert} title={words.notSaved} />
          ))
        )}
      </div>
      {preview && <ImportReview preview={preview} />}
      {/* In sight however long the list is. */}
      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-card py-4 max-sm:*:flex-auto">
        {canAdd ? (
          <Button disabled={adding.isPending} onClick={() => adding.mutate(preview)}>
            {adding.isPending
              ? words.confirming
              : words.confirm(t.exchange.orders(preview.orders.length, formatNumber))}
          </Button>
        ) : (
          (preview ? preview.status !== "ready" : canRetry(reading.error)) && (
            <Button onClick={again}>{preview ? words.again : t.failure.retry}</Button>
          )
        )}
        <Button variant="outline" disabled={adding.isPending} onClick={another}>
          {words.another}
        </Button>
      </div>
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
        <p role="status" className="text-muted-foreground">
          {words.loading}
        </p>
        <div aria-hidden className="mt-4 divide-y rounded-xl border motion-safe:animate-pulse">
          {["w-40", "w-52", "w-32"].map((width) => (
            <div key={width} className="p-5">
              <div className={`h-4 rounded-sm bg-muted ${width}`} />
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
      <div className="flex flex-col items-start gap-4">
        <div role="status" className="w-full">
          <Notice icon={FolderOpen} title={words.empty}>
            <p>{words.emptyHelp}</p>
          </Notice>
        </div>
        {refresh}
      </div>
    );
  }
  return (
    <section aria-labelledby="order-files" className="flex flex-col items-start gap-4">
      <h2 id="order-files" className="text-lg font-semibold">
        {words.choose}
      </h2>
      <ul className="w-full divide-y overflow-hidden rounded-xl border">
        {files.map(({ id, name, modifiedAt }) => (
          <li key={id}>
            <button
              type="button"
              className="focus-ring flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-3 text-start -outline-offset-2 transition-colors hover:bg-accent"
              onClick={() => onChoose({ id, name })}
            >
              <FileText aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <bdi className="block font-medium wrap-anywhere">{name}</bdi>
                <span className="block text-sm text-muted-foreground">
                  {words.changedAt(formatMoment(modifiedAt))}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {isPartial && <p className="text-sm text-muted-foreground">{words.partial}</p>}
      {refresh}
    </section>
  );
}
