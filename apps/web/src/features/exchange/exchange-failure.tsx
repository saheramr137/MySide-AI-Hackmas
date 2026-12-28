import { CircleAlert, CloudOff, Lock, Hourglass } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { ApiError, hasCode } from "@/lib/api-client";

/** Whether the same request could work later. */
export const canRetry = (error: unknown) =>
  !hasCode(error, "PROVIDER_FORBIDDEN", "FORBIDDEN", "NOT_FOUND");

/** What went wrong with the file service, and what to do about it. */
export function ExchangeFailure({ error }: { error: unknown }) {
  const { t, formatNumber } = useI18n();
  const words = t.exchange.failure;
  if (hasCode(error, "PROVIDER_FORBIDDEN", "FORBIDDEN")) {
    return (
      <Notice tone="error" icon={Lock} title={words.access}>
        <p>{words.accessHelp}</p>
      </Notice>
    );
  }
  if (hasCode(error, "RATE_LIMITED") && error instanceof ApiError) {
    const seconds = formatNumber(error.retryAfter || 30);
    return <Notice tone="error" icon={Hourglass} title={words.busy(seconds)} />;
  }
  if (hasCode(error, "NOT_FOUND")) {
    return (
      <Notice tone="error" icon={CircleAlert} title={words.missing}>
        <p>{words.missingHelp}</p>
      </Notice>
    );
  }
  return (
    <Notice tone="error" icon={CloudOff} title={words.unavailable}>
      <p>{words.unavailableHelp}</p>
    </Notice>
  );
}
