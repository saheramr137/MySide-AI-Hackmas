import type { HomeResponse } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Brain, CloudOff, RotateCcw, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { WorkingLight } from "@/components/working-light";
import { transcribe } from "@/features/agent/api-agent";
import { Composer } from "@/features/agent/composer";
import { Request } from "@/features/agent/request";
import { Suggestions } from "@/features/agent/suggestions";
import { useI18n } from "@/i18n/i18n";
import { agentStatusQuery } from "@/lib/queries";
import { askHome, focusListQuery } from "./queries";

interface HomeTurn {
  id: number;
  text: string;
  reply:
    { phase: "thinking" } | { phase: "failed" } | { phase: "answered"; response: HomeResponse };
}

/**
 * What somebody says before any data is open. It finds the data that they mean and goes there with their words, so that nothing is calculated, and no
 * model asked, before it is clear what this is about.
 */
export function useHomeConversation() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<readonly HomeTurn[]>([]);
  const nextId = useRef(1);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const isThinking = turns.at(-1)?.reply.phase === "thinking";
  const update = (id: number, reply: HomeTurn["reply"]) =>
    setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, reply } : turn)));
  const open = (datasetId: string, say: string) =>
    void navigate(`/data/${datasetId}`, { state: { say } });

  async function run(id: number, text: string) {
    const controller = new AbortController();
    active.current = controller;
    try {
      const response = await askHome(text, controller.signal);
      if (controller.signal.aborted) return;
      update(id, { phase: "answered", response });
      if (response.kind === "open") open(response.source.id, text);
    } catch {
      if (!controller.signal.aborted) update(id, { phase: "failed" });
    }
  }
  return {
    draft,
    setDraft,
    turns,
    isThinking,
    open,
    send: (value: string) => {
      const text = value.trim();
      if (!text || isThinking) return;
      const id = nextId.current++;
      setDraft("");
      setTurns((all) => [...all, { id, text, reply: { phase: "thinking" } }]);
      void run(id, text);
    },
    retry: ({ id, text }: HomeTurn) => {
      update(id, { phase: "thinking" });
      void run(id, text);
    },
    stop: () => {
      active.current?.abort();
      const last = turns.at(-1);
      if (last?.reply.phase !== "thinking") return;
      setTurns((all) => all.filter(({ id }) => id !== last.id));
      setDraft(last.text);
    },
  };
}
export type HomeConversation = ReturnType<typeof useHomeConversation>;

/** The same agent as beside the data, on the page where a person begins. */
export function HomeAgent({
  conversation,
  canImport,
  hasData,
}: {
  conversation: HomeConversation;
  canImport: boolean;
  hasData: boolean;
}) {
  const { t, formatNumber } = useI18n();
  const words = t.focus.home;
  const own = words.agent;
  const { turns, isThinking, send } = conversation;
  const canHear = useQuery(agentStatusQuery).data?.speech;
  const known = useQuery(focusListQuery).data?.items.length ?? 0;
  const newest = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (newest.current) scroller.current?.scrollTo?.({ top: newest.current.offsetTop - 12 });
  }, [turns]);
  const offered = (
    <Suggestions
      label={t.data.ask.examples}
      items={known > 0 ? [words.ask.attention, words.ask.goal, words.ask.memory] : []}
      disabled={isThinking}
      onChoose={send}
    />
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        role="region"
        aria-label={t.agent.conversation}
        tabIndex={0}
        data-scrolls
        className="focus-ring relative min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-6 -outline-offset-2!"
      >
        <div className="flex flex-col gap-6">
          {turns.length === 0 ? (
            <div className="flex flex-col gap-2">
              <p className="heading-lead text-balance">{own.welcome}</p>
              <p className="text-pretty text-muted-foreground">
                {hasData ? own.promise : own.empty}
              </p>
            </div>
          ) : (
            <div role="log" className="flex flex-col gap-7">
              {turns.map((turn, index) => (
                <article
                  key={turn.id}
                  ref={index === turns.length - 1 ? newest : null}
                  className="flex animate-arrive flex-col gap-4 motion-reduce:animate-none"
                >
                  <Request>{turn.text}</Request>
                  <div className="flex min-w-0 flex-col gap-3">
                    <Reply
                      turn={turn}
                      conversation={conversation}
                      canImport={canImport}
                      disabled={isThinking || index < turns.length - 1}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
          {!isThinking && offered}
          <Link
            to="/memory"
            className="focus-ring flex w-fit items-center gap-2 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline max-lg:min-h-11"
          >
            <Brain aria-hidden className="size-4 shrink-0" />
            {known > 0 ? t.focus.memory.link(formatNumber(known)) : t.focus.memory.linkNone}
          </Link>
          <p className="flex gap-2 text-sm text-muted-foreground">
            <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t.focus.why.exact}
          </p>
        </div>
      </div>
      {hasData && (
        <div className="px-3 pb-3">
          <Composer
            agent={{ canHear, transcribe }}
            conversation={conversation}
            text={{ label: own.label, placeholder: own.placeholder }}
          />
        </div>
      )}
    </div>
  );
}

function Reply({
  turn,
  conversation,
  canImport,
  disabled,
}: {
  turn: HomeTurn;
  conversation: HomeConversation;
  canImport: boolean;
  disabled: boolean;
}) {
  const { t, locale } = useI18n();
  const words = t.focus.home.agent;
  const { reply } = turn;
  if (reply.phase === "thinking") {
    return (
      <>
        <p className="text-muted-foreground">{t.data.ask.thinking}</p>
        <WorkingLight className="w-full" />
      </>
    );
  }
  if (reply.phase === "failed") {
    return (
      <>
        <p className="flex items-start gap-2">
          <CloudOff aria-hidden className="mt-1 size-4 shrink-0 text-destructive" />
          {words.failed}
        </p>
        <Button
          variant="outline"
          className="w-fit"
          disabled={disabled}
          onClick={() => conversation.retry(turn)}
        >
          <RotateCcw aria-hidden />
          {t.agent.retry}
        </Button>
      </>
    );
  }
  const { response } = reply;
  switch (response.kind) {
    case "open":
      return (
        <p>
          <bdi>{words.opening(`\u2068${response.source.title}\u2069`)}</bdi>
        </p>
      );
    case "choose":
      return (
        <>
          <p className="text-pretty">{words.which}</p>
          <ul className="flex flex-col gap-1.5">
            {response.sources.map(({ id, title, isNamed }) => (
              <li key={id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => conversation.open(id, turn.text)}
                  className="group focus-ring flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border bg-card/80 px-3.5 py-2 text-start transition-colors hover:border-input hover:bg-accent disabled:pointer-events-none disabled:opacity-55"
                >
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <bdi className="font-medium">{title}</bdi>
                    {isNamed && (
                      <span className="block text-sm text-muted-foreground">{words.named}</span>
                    )}
                  </span>
                  <ArrowRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100"
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      );
    case "findings":
      return (
        <ul className="flex flex-col gap-4">
          {response.sources.map(({ id, title, finding, insight }) => (
            <li key={id} className="flex flex-col gap-1.5">
              <p className="text-sm text-muted-foreground">
                <bdi>{title}</bdi>
              </p>
              <p className="text-pretty">
                <bdi>{finding ? finding.text[locale] : words.noFinding}</bdi>
              </p>
              {finding?.detail && (
                <p className="text-sm text-pretty text-muted-foreground">
                  <bdi>{finding.detail[locale]}</bdi>
                </p>
              )}
              {insight && (
                <p className="text-pretty">
                  <span className="block text-sm text-muted-foreground">{t.focus.closer}</span>
                  <bdi>{insight.text[locale]}</bdi>
                </p>
              )}
              <Button asChild variant="outline" className="w-fit">
                <Link to={`/data/${id}${finding ? `?view=${finding.view}` : ""}`}>
                  {t.focus.home.open}
                  <ArrowRight aria-hidden className="rtl:-scale-x-100" />
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      );
    case "memory":
      return (
        <>
          <p>{words.memory}</p>
          <Button asChild variant="outline" className="w-fit">
            <Link to="/memory">
              <Brain aria-hidden />
              {t.focus.memory.title}
            </Link>
          </Button>
        </>
      );
    case "nothing":
      return (
        <p className="text-pretty">
          {response.reason === "no_data"
            ? canImport
              ? words.empty
              : t.data.home.noFiles
            : words.nothingKnown}
        </p>
      );
  }
}
