import { useQuery } from "@tanstack/react-query";
import { Brain, CloudOff, Hourglass, RotateCcw, ShieldCheck, TableProperties } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { WorkingLight } from "@/components/working-light";
import { transcribe } from "@/features/agent/api-agent";
import { Composer } from "@/features/agent/composer";
import { Request } from "@/features/agent/request";
import { Suggestions } from "@/features/agent/suggestions";
import { FocusProposalCard, type Trial } from "@/features/focus/proposal";
import { inLanguage, useI18n } from "@/i18n/i18n";
import type { DiscoveryResponse } from "@myside/contracts";
import { agentStatusQuery } from "@/lib/queries";
import { AnswerWords } from "./answer-words";
import { canRepeat, type DataConversation, type DataTurn } from "./use-data-conversation";

interface DataPanelProps {
  datasetId: string;
  /** Whether they can tell something about themselves, which needs no model. */
  canTell: boolean;
  /** What somebody can ask about themselves, sent as their own words. */
  sayings: readonly string[];
  /** Made by the server from the columns that this person can use. */
  suggestions: DiscoveryResponse["questions"];
  /** Whether questions in the person's own words can be answered. Suggestions always can. */
  canAsk: boolean;
  conversation: DataConversation;
  /** How many things are remembered that count here. */
  known: number;
  /** Shows the page as something would change it. */
  onTry: (trial: Trial) => void;
}

/** Questions about the dataset on the page. The answers themselves are shown there. */
export function DataPanel(props: DataPanelProps) {
  const { datasetId, canTell, sayings, suggestions, canAsk, conversation, known, onTry } = props;
  const { t, locale, formatNumber } = useI18n();
  const words = t.data.ask;
  const { turns, isThinking, suggest, restart } = conversation;
  const canHear = useQuery(agentStatusQuery).data?.speech;
  const scroller = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLElement>(null);
  useEffect(() => {
    // As far down as there is something, but never past the beginning of the newest question.
    if (newest.current) scroller.current?.scrollTo?.({ top: newest.current.offsetTop - 12 });
  }, [turns]);
  const items = suggestions.map(({ id, text }) => ({ id, text: text[locale] }));
  /** What has just been answered, and what its answer offers itself, is no news. */
  const last = turns.at(-1);
  const response = last?.reply.phase === "answered" ? last.reply.response : null;
  const isNext =
    response?.kind === "answer"
      ? response.followUps
      : response?.kind === "focus"
        ? response.next
        : [];
  const plain = (text: string) => text.replace(/[\u2066-\u2069?.!؟]/g, "").trim();
  const justNow = new Set(
    [...(last ? [last.text] : []), ...isNext.map(({ text }) => text[locale])].map(plain),
  );
  const isAsked = (text: string) => justNow.has(plain(text));
  const offered = (
    <Suggestions
      label={words.examples}
      items={[...sayings, ...items.map(({ text }) => text)]
        .filter((text) => !isAsked(text))
        .slice(0, 6)}
      disabled={isThinking}
      onChoose={(text) => {
        const item = items.find((one) => one.text === text);
        if (item) suggest(item);
        else conversation.send(text);
      }}
    />
  );
  const privacy = canAsk && (
    <p className="flex gap-2 text-sm text-muted-foreground">
      <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
      {words.privacy}
    </p>
  );

  const memory = (
    <Link
      to="/memory"
      className="focus-ring flex w-fit items-center gap-2 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline max-lg:min-h-11"
    >
      <Brain aria-hidden className="size-4 shrink-0" />
      {known > 0 ? t.focus.memory.link(formatNumber(known)) : t.focus.memory.linkNone}
    </Link>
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
        {turns.length === 0 ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <p className="heading-lead text-balance">{words.welcome}</p>
              <p className="text-pretty text-muted-foreground">
                {canAsk ? words.promise : canTell ? t.focus.promise : words.onlySuggestions}
              </p>
            </div>
            {offered}
            {memory}
            {privacy}
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <Button variant="outline" className="w-fit" onClick={restart}>
              <RotateCcw aria-hidden />
              {words.again}
            </Button>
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
                      datasetId={datasetId}
                      turn={turn}
                      conversation={conversation}
                      onTry={onTry}
                      disabled={isThinking || index < turns.length - 1}
                    />
                  </div>
                </article>
              ))}
            </div>
            {!isThinking && offered}
            {memory}
            {privacy}
          </div>
        )}
      </div>
      {(canAsk || canTell) && (
        <div className="px-3 pb-3">
          <Composer agent={{ canHear, transcribe }} conversation={conversation} text={words} />
        </div>
      )}
    </div>
  );
}

interface ReplyProps {
  datasetId: string;
  turn: DataTurn;
  conversation: DataConversation;
  onTry: (trial: Trial) => void;
  /** Only the last question can still be answered. */
  disabled: boolean;
}

function Reply({ datasetId, turn, conversation, onTry, disabled }: ReplyProps) {
  const { t, locale } = useI18n();
  const words = t.data.ask;
  const { reply } = turn;
  if (reply.phase === "thinking") {
    return (
      <>
        <p className="text-muted-foreground">{words.thinking}</p>
        <WorkingLight className="w-full" />
      </>
    );
  }
  if (reply.phase === "failed") {
    const { problem } = reply;
    const Icon = problem.kind === "limited" ? Hourglass : CloudOff;
    return (
      <>
        <p className="flex items-start gap-2">
          <Icon aria-hidden className="mt-1 size-4 shrink-0 text-destructive" />
          {problem.kind === "limited" ? words.limited(problem.isLong) : words[problem.kind]}
        </p>
        {canRepeat(turn.ask, problem) && (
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
  // In the language of the question, also if the page is in the other one.
  const language = response.language ?? locale;
  const { t: own, dir } = inLanguage(language);
  switch (response.kind) {
    case "answer": {
      const { told, answerId, followUps } = response;
      const isShown = conversation.shown?.turnId === turn.id;
      const next = followUps.map(({ id, text }) => ({ id, text: text[language] }));
      return (
        <>
          <AnswerWords told={told} language={response.language} />
          {!isShown && (
            <Button variant="outline" className="w-fit" onClick={() => conversation.show(turn.id)}>
              <TableProperties aria-hidden />
              {words.show}
            </Button>
          )}
          {!disabled && next.length > 0 && (
            <div className="mt-2">
              <Suggestions
                label={words.goOn}
                items={next.map(({ text }) => text)}
                disabled={disabled}
                onChoose={(text) => {
                  const chosen = next.find((one) => one.text === text);
                  if (chosen) conversation.follow(answerId, chosen);
                }}
              />
            </div>
          )}
        </>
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
        <p lang={language} dir={dir}>
          {own.data.ask.noValues}
        </p>
      ) : (
        <>
          <p lang={language} dir={dir}>
            {own.data.ask.whichValue(isolate(field), isolate(said))}
          </p>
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
    case "focus_proposal":
      return (
        <FocusProposalCard
          datasetId={datasetId}
          conversationId={response.conversationId}
          proposal={response.proposal}
          disabled={disabled}
          settled={conversation.settled[response.proposal.proposalId]}
          onTry={onTry}
          onSettled={(outcome) => {
            conversation.settle(response.proposal.proposalId, outcome);
            // Their page is what has changed.
            if (outcome === "saved") conversation.hide();
          }}
        />
      );
    case "focus": {
      const next = response.next.map(({ id, text }) => ({ id, text: text[language] }));
      return (
        <>
          <ul className="flex flex-col gap-2">
            {response.lines.map((line) => (
              <li key={line.en} className="text-pretty">
                <bdi>{line[language]}</bdi>
              </li>
            ))}
          </ul>
          {!disabled && (
            <Suggestions
              label={own.data.ask.goOn}
              items={next.map(({ text }) => text)}
              disabled={disabled}
              onChoose={(text) => {
                const chosen = next.find((one) => one.text === text);
                if (chosen) conversation.suggest(chosen);
              }}
            />
          )}
        </>
      );
    }
    case "declined":
      return (
        <p lang={language} dir={dir}>
          {own.data.ask.declined[response.reason]}
        </p>
      );
  }
}
