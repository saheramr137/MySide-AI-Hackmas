import { ArrowLeft, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useMe } from "@/features/session/session";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";

interface ExchangePageProps {
  title: string;
  intro: string;
  /** Rendered only for someone who may use it, so that nobody else's page asks the server. */
  children: ReactNode;
}

/** The frame of the pages that bring orders in and send reports out. */
export function ExchangePage({ title, intro, children }: ExchangePageProps) {
  const { t } = useI18n();
  const isAllowed = useMe().permissions.includes("orders.exchange");
  return (
    <AppShell title={title} agent={null} agentSheet={null}>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div>
          <Button asChild variant="link" size="inline" className="mb-3">
            <Link to="/orders">
              <ArrowLeft aria-hidden className="rtl:-scale-x-100" />
              {t.exchange.back}
            </Link>
          </Button>
          <WorkspaceTitle>{title}</WorkspaceTitle>
          <p className="mt-1 text-muted-foreground">{intro}</p>
        </div>
        {isAllowed ? (
          children
        ) : (
          <Notice icon={Lock} title={t.exchange.forbidden}>
            <p>{t.exchange.forbiddenHelp}</p>
          </Notice>
        )}
      </div>
    </AppShell>
  );
}
