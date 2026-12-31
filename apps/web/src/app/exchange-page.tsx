import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { PageBody, PageHeader } from "@/components/page-header";
import { StatePanel } from "@/components/state-panel";
import { useMe } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";

interface ExchangePageProps {
  title: string;
  /** What the page is for, or how far the person has come. */
  note: ReactNode;
  isWorking?: boolean;
  /** Rendered only for someone who may use it, so that nobody else's page asks the server. */
  children: ReactNode;
}

/** The frame of the pages that bring orders in and send reports out. */
export function ExchangePage({ title, note, isWorking = false, children }: ExchangePageProps) {
  const { t } = useI18n();
  const isAllowed = useMe().permissions.includes("orders.exchange");
  return (
    <AppShell title={title} agent={null} agentSheet={null}>
      <PageHeader
        title={title}
        back={{ to: "/orders", label: t.exchange.back }}
        note={isAllowed && note}
        isWorking={isWorking}
      />
      <PageBody>
        <div className="max-w-4xl">
          {isAllowed ? (
            children
          ) : (
            <StatePanel icon={Lock} title={t.exchange.forbidden}>
              <p>{t.exchange.forbiddenHelp}</p>
            </StatePanel>
          )}
        </div>
      </PageBody>
    </AppShell>
  );
}
