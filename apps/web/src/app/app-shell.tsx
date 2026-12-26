import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { ThemeToggle } from "./theme-toggle";

interface AppShellProps {
  title: string;
  /** The agent's content. On small screens the page offers it through `agentSheet` instead. */
  agent: ReactNode;
  /** Pass null to hide the bar while a proposal needs the person's decision. */
  agentSheet: ReactNode;
  children: ReactNode;
}

export function AppShell({ title, agent, agentSheet, children }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <title>{`${title} | MySide AI`}</title>
      <header className="flex h-16 items-center justify-between ps-5 pe-3 lg:px-8">
        <div className="flex items-center gap-4 sm:gap-8">
          <Wordmark />
          <nav aria-label="Workspaces" className="flex gap-1">
            <WorkspaceLink to="/tasks">Tasks</WorkspaceLink>
            <WorkspaceLink to="/orders">Orders</WorkspaceLink>
          </nav>
        </div>
        <ThemeToggle />
      </header>
      <div className="flex flex-1">
        <main className="min-w-0 flex-1 px-5 pt-6 pb-28 lg:px-8 lg:pb-12">
          <div className="mx-auto max-w-5xl">{children}</div>
        </main>
        <aside
          aria-labelledby="agent-title"
          className="hidden w-88 shrink-0 border-s px-6 pt-6 lg:block"
        >
          <h2 id="agent-title" className="mb-3 text-lg font-semibold">
            Change your view
          </h2>
          {agent}
        </aside>
      </div>
      {agentSheet && (
        <div className="fixed inset-x-0 bottom-0 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          {agentSheet}
        </div>
      )}
    </div>
  );
}

function WorkspaceLink({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      className="flex h-11 items-center rounded-md px-3 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-[current=page]:font-medium aria-[current=page]:text-foreground"
    >
      {children}
    </NavLink>
  );
}

/** One square, two sides: the same thing seen from different places. */
function Wordmark() {
  return (
    <p className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
      <span aria-hidden className="flex h-5 gap-0.5">
        <span className="w-2 rounded-s-sm bg-foreground" />
        <span className="w-2 rounded-e-sm bg-primary" />
      </span>
      <span className="max-sm:sr-only">MySide</span>
    </p>
  );
}
