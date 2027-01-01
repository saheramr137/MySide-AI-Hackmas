import { cn } from "cn";
import { PanelRightClose } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import type { AgentPlace } from "@/features/agent/use-agent-sheet";
import { DemoBar } from "@/features/demo/demo-bar";
import { useMe } from "@/features/session/session";
import { useDeviceChoice } from "@/hooks/use-device-choice";
import { DESKTOP, useMedia } from "@/hooks/use-media";
import { useI18n } from "@/i18n/i18n";
import { CommandMenu } from "./command-menu";
import { OrdersAlert } from "./orders-alert";
import { PhoneBars } from "./phone-bars";
import { useSearch } from "./search";
import { Sidebar } from "./sidebar";

interface AppShellProps {
  title: string;
  /** The agent's content, or null while there is nothing to ask. Small screens use `agentSheet`. */
  agent: ReactNode;
  /** Pass null to hide the bar while a proposal needs the person's decision. */
  agentSheet: ReactNode;
  /** Whether the agent has something to say that the page does not show. */
  agentPlace?: AgentPlace | undefined;
  /** Sends a request to the agent of this page, from wherever it was written. */
  onAsk?: ((request: string) => void) | undefined;
  children: ReactNode;
}

/**
 * Paper is for the records, night is for the agent. Desktop: a sidebar, the workspace as a sheet of paper, and the agent
 * beside it; each scrolls on its own. Small screens: one scrolling page, the ways to other pages at its foot, and the
 * agent in a sheet above them.
 */
export function AppShell(props: AppShellProps) {
  const { title, agent, agentSheet, agentPlace, onAsk, children } = props;
  const { t } = useI18n();
  const isDesktop = useMedia(DESKTOP);
  const hasSharedRecords = useMe().permissions.includes("orders.read");
  const [searched, setSearched] = useSearch();
  const isSearching = searched !== null;
  const [isAgentHidden, setIsAgentHidden] = useDeviceChoice("myside-agent-hidden");
  // Hidden, it still comes when a request was made elsewhere on the page and the answer is there.
  const isAgentShown = Boolean(agent) && (!isAgentHidden || agentPlace?.isWanted === true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey) return;
      event.preventDefault();
      setSearched(isSearching ? null : "");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isSearching, setSearched]);

  const parts = { hasSharedRecords, onSearch: () => setSearched("") };
  return (
    <div
      // For what the page says only while the agent, who says it too, is out of sight.
      data-agent={isAgentShown ? "beside" : undefined}
      className="group/shell mx-auto flex min-h-dvh max-w-480 flex-col lg:h-dvh lg:flex-row"
    >
      <title>{`${title} | MySide AI`}</title>
      <a
        href="#content"
        className="focus-ring fixed start-3 -top-20 z-50 rounded-full bg-strong px-5 py-2.5 text-sm font-semibold text-strong-foreground focus-visible:top-3"
        onClick={(event) => {
          // The address stays the same, so that going back leads to the page before.
          event.preventDefault();
          document.getElementById("content")?.focus();
        }}
      >
        {t.shell.skip}
      </a>
      <header className="shrink-0">
        {isDesktop ? <Sidebar {...parts} /> : <PhoneBars {...parts} />}
      </header>
      <main
        id="content"
        tabIndex={-1}
        className={cn(
          "min-w-0 flex-1 scroll-pt-20 border-t bg-card text-card-foreground outline-none lg:my-2 lg:overflow-y-auto lg:rounded-xl lg:border lg:shadow-raised",
          !isAgentShown && "lg:me-2",
        )}
      >
        <DemoBar />
        {/* It is `relative` to hold the texts for screen readers, which are absolute: placed in the window instead, they
            would make it scroll as well. On phones it ends above the bars at the foot of the page. */}
        <div className={cn("relative", agentSheet ? "max-lg:pb-36" : "max-lg:pb-20")}>
          {hasSharedRecords && <OrdersAlert />}
          {children}
        </div>
      </main>
      {isAgentShown && (
        <aside
          aria-labelledby="agent-title"
          className="hidden w-[min(23rem,34vw)] shrink-0 p-2 lg:flex 2xl:w-100"
        >
          <div className="night dark flex min-w-0 flex-1 flex-col overflow-clip rounded-xl dark:border">
            <div className="flex items-center justify-between gap-2 py-2.5 ps-5 pe-2.5">
              <h2 id="agent-title" className="flex items-center gap-2.5 font-semibold">
                <BrandMark className="h-5" />
                {t.agent.title}
              </h2>
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground"
                aria-label={t.shell.hideAgent}
                title={t.shell.hideAgent}
                onClick={() => {
                  setIsAgentHidden(true);
                  agentPlace?.setIsWanted(false);
                  document.getElementById("workspace-title")?.focus();
                }}
              >
                <PanelRightClose aria-hidden className="rtl:-scale-x-100" />
              </Button>
            </div>
            {agent}
          </div>
        </aside>
      )}
      {agent && isDesktop && !isAgentShown && (
        <div className="dark fixed end-6 bottom-6 z-30">
          <button
            type="button"
            className="focus-ring flex h-12 cursor-pointer items-center gap-2.5 rounded-full border bg-background pe-5 ps-4 font-semibold text-foreground shadow-popover transition-colors hover:bg-accent"
            onClick={() => setIsAgentHidden(false)}
          >
            <BrandMark className="h-5" />
            {t.shell.showAgent}
          </button>
        </div>
      )}
      <CommandMenu
        text={searched}
        onText={setSearched}
        onAsk={
          onAsk &&
          ((request) => {
            agentPlace?.setIsWanted(true);
            onAsk(request);
          })
        }
      />
      {agentSheet && (
        <div className="fixed inset-x-0 bottom-(--bar) z-30 px-3 pb-2.5 lg:hidden">
          {agentSheet}
        </div>
      )}
    </div>
  );
}
