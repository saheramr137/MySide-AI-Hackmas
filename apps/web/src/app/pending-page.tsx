import type { UseQueryResult } from "@tanstack/react-query";
import { WorkspacePending } from "@/features/workspace/workspace-pending";
import { hasCode } from "@/lib/api-client";
import { AppShell } from "./app-shell";

interface PendingPageProps {
  text: { label: string; loading: string; failed: string };
  /** What the page needs before it can show anything. */
  queries: UseQueryResult[];
}

export function PendingPage({ text, queries }: PendingPageProps) {
  const failed = queries.filter((query) => query.isError);
  return (
    <AppShell title={text.label} agent={null} agentSheet={null}>
      <WorkspacePending
        title={text.label}
        status={failed.length > 0 ? text.failed : text.loading}
        failure={
          failed.length > 0
            ? {
                retry: () => failed.forEach((query) => void query.refetch()),
                retrying: failed.some((query) => query.isFetching),
                isMissing: failed.some(({ error }) => hasCode(error, "NOT_FOUND")),
              }
            : undefined
        }
      />
    </AppShell>
  );
}
