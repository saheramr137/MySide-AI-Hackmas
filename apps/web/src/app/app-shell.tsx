import { cn } from "cn";
import { ListChecks, Settings, ShoppingBag, Table2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { Mark } from "@/components/mark";
import { Button } from "@/components/ui/button";
import { DemoBar } from "@/features/demo/demo-bar";
import { useMe } from "@/features/session/session";
import { useLanguage } from "@/features/settings/use-preferences";
import { useI18n } from "@/i18n/i18n";
import { LanguageToggle } from "./language-toggle";
import { OrdersAlert } from "./orders-alert";
import { SignOutButton } from "./sign-out-button";
import { ThemeToggle } from "./theme-toggle";

interface AppShellProps {
  title: string;
  /** The agent's content, or null while there is nothing to change. Small screens use `agentSheet`. */
  agent: ReactNode;
  /** Pass null to hide the bar while a proposal needs the person's decision. */
  agentSheet: ReactNode;
  children: ReactNode;
}

/**
 * Desktop: a rail, the workspace as a raised page, and the agent beside it; each scrolls on its own.
 * Small screens: a top bar and one scrolling page, with the agent in a sheet.
 */
export function AppShell({ title, agent, agentSheet, children }: AppShellProps) {
  const { t } = useI18n();
  const language = useLanguage();
  const hasSharedRecords = useMe().permissions.includes("orders.read");
  return (
    <div className="mx-auto flex min-h-dvh max-w-480 flex-col lg:h-dvh lg:flex-row">
      <title>{`${title} | MySide AI`}</title>
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-x-2 ps-4 pe-2 lg:flex-nowrap lg:w-23 lg:flex-col lg:px-2 lg:py-5">
        <div className="flex items-center gap-2 sm:gap-3 lg:flex-col lg:gap-7">
          <p>
            <Mark className="size-7 lg:size-8" />
            <span className="sr-only">MySide</span>
          </p>
          <nav aria-label={t.nav.label} className="flex gap-1 lg:flex-col lg:gap-2">
            <WorkspaceLink to="/data" icon={Table2}>
              {t.data.label}
            </WorkspaceLink>
            {hasSharedRecords && (
              <>
                <WorkspaceLink to="/orders" icon={ShoppingBag}>
                  {t.orders.label}
                </WorkspaceLink>
                <WorkspaceLink to="/tasks" icon={ListChecks}>
                  {t.tasks.label}
                </WorkspaceLink>
              </>
            )}
          </nav>
        </div>
        <div className="flex lg:flex-col lg:gap-1">
          <LanguageToggle onChoose={language.choose} />
          {/* On a phone these two are in settings. */}
          <div className="contents max-sm:hidden">
            <ThemeToggle />
          </div>
          <Button asChild variant="ghost" size="icon" className="lg:self-center">
            <NavLink
              to="/settings"
              aria-label={t.settings.title}
              title={t.settings.title}
              className="aria-[current=page]:bg-accent aria-[current=page]:text-primary"
            >
              <Settings aria-hidden />
            </NavLink>
          </Button>
          <div className="contents max-sm:hidden">
            <SignOutButton />
          </div>
        </div>
      </header>
      <main
        className={cn(
          "lit-panel min-w-0 flex-1 border-t bg-card text-card-foreground lg:my-2.5 lg:overflow-y-auto lg:rounded-xl lg:border lg:shadow-raised",
          !agent && "lg:me-2.5",
        )}
      >
        <DemoBar />
        {/* Padding sits inside, so that sticky actions reach the edge of the page. It is `relative` to hold the texts for
            screen readers, which are absolute: placed in the window instead, they would make it scroll as well. */}
        <div className="relative mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-9 lg:pb-10">
          {hasSharedRecords && <OrdersAlert />}
          {children}
        </div>
      </main>
      {agent && (
        <aside
          aria-labelledby="agent-title"
          className="hidden w-[min(22rem,35vw)] shrink-0 flex-col lg:flex 2xl:w-96"
        >
          <h2 id="agent-title" className="flex items-center gap-2.5 px-5 pt-6 pb-4 font-semibold">
            <Mark className="size-5" />
            {t.agent.title}
          </h2>
          {agent}
        </aside>
      )}
      {agentSheet && (
        <div className="fixed inset-x-0 bottom-0 bg-linear-to-t from-card from-70% to-transparent p-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden">
          {agentSheet}
        </div>
      )}
    </div>
  );
}

interface WorkspaceLinkProps {
  to: string;
  icon: LucideIcon;
  children: string;
}

function WorkspaceLink({ to, icon: Icon, children }: WorkspaceLinkProps) {
  return (
    <NavLink
      to={to}
      className="group focus-ring flex h-11 items-center gap-2 rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground sm:px-3 lg:h-auto lg:w-19 lg:flex-col lg:gap-1.5 lg:rounded-lg lg:px-1 lg:py-2 lg:text-xs lg:aria-[current=page]:bg-transparent"
    >
      <span className="grid place-items-center rounded-lg border border-transparent transition-colors group-hover:bg-accent group-aria-[current=page]:text-primary max-lg:contents lg:h-10 lg:w-14 lg:group-aria-[current=page]:border-border lg:group-aria-[current=page]:bg-card lg:group-aria-[current=page]:shadow-raised">
        <Icon aria-hidden className="size-5 shrink-0 max-sm:hidden" />
      </span>
      {children}
    </NavLink>
  );
}
