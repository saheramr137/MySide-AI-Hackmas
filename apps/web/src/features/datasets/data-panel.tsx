import { useQuery } from "@tanstack/react-query";
import { CloudOff, Hourglass, RotateCcw, ShieldCheck, TableProperties } from "lucide-react";
import { useEffect, useRef } from "react";
import { Mark } from "@/components/mark";
import { Button } from "@/components/ui/button";
import { transcribe } from "@/features/agent/api-agent";
import { Composer } from "@/features/agent/composer";
import { Suggestions } from "@/features/agent/suggestions";
import { useI18n } from "@/i18n/i18n";
import type { DiscoveryResponse } from "@myside/contracts";
import { agentStatusQuery } from "@/lib/queries";
import { isWholeQuestion, type DataConversation, type DataTurn } from "./use-data-conversation";

interface DataPanelProps {
  /** Made by the server from the columns that this person can use. */
  suggestions: DiscoveryResponse["questions"];
  /** Whether questions in the person's own words can be answered. Suggestions always can. */
  canAsk: boolean;
  conversation: DataConversation;
}

/** Questions about the dataset on the page. The answers themselves are shown there. */
export function DataPanel({ suggestions, canAsk, conversation }: DataPanelProps) {
  const { t, locale } = useI18n();
  const words = t.data.ask;
  const { turns, isThinking, suggest, restart } = conversation;
  const canHear = useQuery(agentStatusQuery).data?.speech;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (turns.length > 0) scroller.current?.scrollTo?.({ top: scroller.current.scrollHeight });
  }, [turns]);
  const items = suggestions.map(({ id, text }) => ({ id, text: text[locale] }));
  const offered = (
    <Suggestions
      label={words.examples}
      items={items.map(({ text }) => text)}
      disabled={isThinking}
      onChoose={(text) => {
        const item = items.find((one) => one.text === text);
        if (item) suggest(item);
      }}
    />
  );
  const privacy = canAsk && (
    <p className="flex gap-2 text-sm text-muted-foreground">
      <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
      {words.privacy}
    </p>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        role="region"
        aria-label={t.agent.conversation}
        tabIndex={0}
        className="focus-ring relative min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-6 -outline-offset-2!"
      >
        {turns.length === 0 ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <p className="text-xl font-semibold text-balance">{words.welcome}</p>
              <p className="text-muted-foreground">
                {canAsk ? words.promise : words.onlySuggestions}
              </p>
            </div>
            {offered}
            {privacy}
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <Button variant="outline" className="w-fit" onClick={restart}>
              <RotateCcw aria-hidden />
              {words.again}
            </Button>
            <div role="log" className="flex flex-col gap-6">
              {turns.map((turn, index) => (
                <article
                  key={turn.id}
                  className="flex animate-arrive flex-col gap-4 motion-reduce:animate-none"
                >
                  <p className="ms-8 w-fit self-end rounded-lg rounded-ee-sm bg-muted px-3.5 py-2 wrap-anywhere">
                    <span className="sr-only">{t.agent.asked} </span>
                    <bdi>{turn.text}</bdi>
                  </p>
                  <div className="flex gap-3">
                    <Mark className="mt-0.5 size-5" working={turn.reply.phase === "thinking"} />
                    <div className="flex min-w-0 flex-1 flex-col gap-3">
                      <Reply
                        turn={turn}
                        conversation={conversation}
                        disabled={isThinking || index < turns.length - 1}
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
            {!isThinking && offered}
            {privacy}
          </div>
        )}
      </div>
      {canAsk && (
        <div className="px-4 pb-4">
          <Composer agent={{ canHear, transcribe }} conversation={conversation} text={words} />
        </div>
      )}
    </div>
  );
}

interface ReplyProps {
  turn: DataTurn;
  conversation: DataConversation;
  /** Only the last question can still be answered. */
  disabled: boolean;
}

function Reply({ turn, conversation, disabled }: ReplyProps) {
  const { t } = useI18n();
  const words = t.data.ask;
  const { reply } = turn;
  if (reply.phase === "thinking") {
    return <p className="text-muted-foreground">{words.thinking}</p>;
  }
  if (reply.phase === "failed") {
    const { problem } = reply;
    const Icon = problem.kind === "limited" ? Hourglass : CloudOff;
    // An old choice stays old, so the whole question is needed again.
    const canRetry = problem.kind !== "stale" || isWholeQuestion(turn.ask);
    return (
      <>
        <p className="flex items-start gap-2">
          <Icon aria-hidden className="mt-1 size-4 shrink-0 text-destructive" />
          {problem.kind === "limited" ? words.limited(problem.isLong) : words[problem.kind]}
        </p>
        {canRetry && (
          <Button
            variant="outline"
            className="w-fit"
            disabled={disabled}
            onClick={() => conversation.retry(turn)}
          >
            <RotateCcw aria-hidden />
            {t.agent.retry}
          </Button>
        )}
      </>
    );
  }
  const { response } = reply;
  switch (response.kind) {
    case "answer": {
      const isShown = conversation.shown?.turnId === turn.id;
      return isShown ? (
        <>
          <p>{words.ready}</p>
          <p className="text-sm text-muted-foreground">{words.shown}</p>
        </>
      ) : (
        <Button variant="outline" className="w-fit" onClick={() => conversation.show(turn.id)}>
          <TableProperties aria-hidden />
          {words.show}
        </Button>
      );
    }
    case "question":
      return (
        <>
          <p>
            <bdi>{response.question}</bdi>
          </p>
          <Suggestions
            label={t.agent.answers}
            items={response.choices}
            disabled={disabled}
            onChoose={conversation.send}
          />
        </>
      );
    case "value_question": {
      const { field, said, choices, questionId } = response;
      const isolate = (text: string) => `\u2068${text}\u2069`;
      return choices.length === 0 ? (
        <p>{words.noValues}</p>
      ) : (
        <>
          <p>{words.whichValue(isolate(field), isolate(said))}</p>
          <Suggestions
            label={t.agent.answers}
            items={choices.map(({ label }) => label)}
            disabled={disabled}
            onChoose={(label) => {
              const choice = choices.find((one) => one.label === label);
              if (choice) conversation.pick(questionId, choice);
            }}
          />
        </>
      );
    }
    case "declined":
      return <p>{words.declined[response.reason]}</p>;
  }
}
