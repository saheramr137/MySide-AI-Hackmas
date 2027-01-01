import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleCheck, CloudUpload, Download, Info } from "lucide-react";
import { DecisionBar } from "@/components/decision-bar";
import { Button, Point } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ExchangeFailure } from "@/features/exchange/exchange-failure";
import { OrderTable } from "@/features/exchange/order-table";
import { orderReportQuery, sendReport } from "@/features/exchange/queries";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { ExchangePage } from "./exchange-page";

export function OrderReportPage() {
  const { title, intro } = useI18n().t.exchange.report;
  return (
    <ExchangePage title={title} note={intro}>
      <Report />
    </ExchangePage>
  );
}

/** What goes out is seen first, because it has names of customers. */
function Report() {
  const { t } = useI18n();
  const words = t.exchange.report;
  const query = useQuery(orderReportQuery);
  const actionId = useActionId();
  const sending = useMutation({
    mutationFn: (expectedRecordsVersion: number) => {
      const content = { expectedRecordsVersion };
      return sendReport({ actionId: actionId(content), ...content });
    },
    onError: async (error) => {
      if (hasCode(error, "STALE_VERSION")) await query.refetch();
    },
  });

  if (!query.data) {
    return query.isError ? (
      <div className="flex flex-col items-start gap-4">
        <p role="alert">{words.failed}</p>
        <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
          {query.isFetching ? t.failure.retrying : t.failure.retry}
        </Button>
      </div>
    ) : (
      <p role="status" className="heading-section">
        {words.loading}
      </p>
    );
  }
  const { rows, recordsVersion, canSend } = query.data;
  return (
    <div className="flex flex-col gap-3">
      <OrderTable
        caption={words.title}
        rows={rows}
        total={words.total}
        numbers={[
          { label: t.exchange.importing.fields.quantity, value: ({ quantity }) => quantity },
          { label: t.orders.completed, value: ({ completed }) => completed },
          { label: words.left, value: ({ left }) => left },
        ]}
      />
      <DecisionBar
        note={canSend ? words.sendHelp : words.downloadOnly}
        isWorking={sending.isPending}
        message={
          <div role="status" className="basis-full empty:hidden">
            {sending.isSuccess ? (
              <Notice tone="safe" icon={CircleCheck} title={words.sent}>
                <p className="wrap-anywhere">
                  {words.sentHelp(`\u2068${sending.data.fileName}\u2069`)}
                </p>
              </Notice>
            ) : hasCode(sending.error, "STALE_VERSION") ? (
              <Notice icon={Info} title={words.changed}>
                <p>{words.changedHelp}</p>
              </Notice>
            ) : (
              sending.isError && <ExchangeFailure error={sending.error} />
            )}
          </div>
        }
      >
        {canSend && (
          <Button disabled={sending.isPending} onClick={() => sending.mutate(recordsVersion)}>
            {sending.isPending ? words.sending : words.send}
            <Point icon={CloudUpload} />
          </Button>
        )}
        <Button asChild variant={canSend ? "outline" : "default"}>
          <a href="/api/reports/orders.csv" download>
            <Download aria-hidden />
            {words.download}
          </a>
        </Button>
      </DecisionBar>
    </div>
  );
}
