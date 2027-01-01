import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ApiError, apiPost, hasCode } from "@/lib/api-client";
import {
  DatasetQueryResponseSchema,
  type AnswerText,
  type DatasetAnswer,
  type DatasetDisplay,
  type DatasetQueryRequest,
  type DatasetQueryResponse,
  type FocusView,
  type Phrase,
  type PreferredDisplay,
} from "@myside/contracts";

/** The words that the service for speech was not sure of. */
export interface Heard {
  unsure: string[];
}

export type Settled = "saved" | "declined" | "tried";
type FocusReply = Extract<DatasetQueryResponse, { kind: "focus" }>;
/** What the page of this conversation shows, and what it does when something is said about that page. */
export interface PageOf {
  view?: FocusView | undefined;
  /** The situation that it follows. */
  situation?: string | undefined;
  onFocus?: (response: FocusReply) => void;
}

export type Problem =
  | { kind: "limited"; isLong: boolean }
  /** The AI is not available. Nothing is shown in its place. */
  | { kind: "noModel" }
  | { kind: "unreachable" }
  /** The data or the access to it is not what the question was about. */
  | { kind: "stale" }
  | { kind: "ended" }
  | { kind: "unexpected" };

type Ask =
  /** `heard` if it was spoken. */
  | { text: string; heard?: Heard }
  | { suggestionId: string }
  | { questionId: string; choiceId: string }
  /** Goes on from an answer with a question that the server has offered with it. */
  | { answerId: string; followUpId: string }
  /** Where the conversation begins. */
  | { viewId: string };
/** Everything but a choice, which belongs to an earlier question. */
export const isWholeQuestion = (ask: Ask) => !("choiceId" in ask);
/** Whether asking the same again could help. What belongs to an old answer stays old, so the question is needed in words. */
export const canRepeat = (ask: Ask, { kind }: Problem) =>
  "followUpId" in ask
    ? kind !== "stale" && kind !== "ended"
    : kind !== "stale" || isWholeQuestion(ask);

export interface DataTurn {
  id: number;
  /** What the person said or picked. */
  text: string;
  ask: Ask;
  reply:
    | { phase: "thinking" }
    | { phase: "failed"; problem: Problem }
    | { phase: "answered"; response: DatasetQueryResponse };
}

/** A view that the person has kept and wants to go on from. */
export interface KeptStart {
  viewId: string;
  title: string;
  display: PreferredDisplay;
}

function problemOf(error: unknown, isFollowUp: boolean): Problem {
  if (!(error instanceof ApiError)) return { kind: "unreachable" };
  if (hasCode(error, "RATE_LIMITED")) return { kind: "limited", isLong: error.retryAfter > 60 };
  if (hasCode(error, "PROVIDER_UNAVAILABLE")) return { kind: "noModel" };
  if (hasCode(error, "STALE_VERSION")) return { kind: "stale" };
  if (isFollowUp && hasCode(error, "NOT_FOUND")) return { kind: "ended" };
  return { kind: error.code === "INVALID_RESPONSE" ? "unexpected" : "unreachable" };
}

/**
 * Questions about one dataset and their answers. The browser keeps only what it shows: what was said before, the last
 * plan and the meaning of a choice stay on the server, and are found by the ID of the conversation.
 */
export function useDataConversation(
  datasetId: string,
  start: KeptStart | null = null,
  page: PageOf = {},
) {
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<readonly DataTurn[]>(() =>
    start
      ? [{ id: 1, text: start.title, ask: { viewId: start.viewId }, reply: { phase: "thinking" } }]
      : [],
  );
  /** What the person has decided about what was to be remembered. The card can be drawn again, and must not ask twice. */
  const [settled, setSettled] = useState<Readonly<Record<string, Settled>>>({});
  /** The answer on the page. Null for the latest. */
  const [selected, setSelected] = useState<number | null>(null);
  const conversationId = useRef<string | undefined>(undefined);
  const nextId = useRef(turns.length + 1);
  const active = useRef<AbortController | null>(null);
  const begin = useEffectEvent(() => {
    if (turns[0]?.reply.phase === "thinking") void run(turns[0]);
  });
  useEffect(() => {
    begin();
    return () => active.current?.abort();
  }, []);

  const update = (id: number, reply: DataTurn["reply"]) =>
    setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, reply } : turn)));

  async function run({ id, ask }: Pick<DataTurn, "id" | "ask">) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const known = conversationId.current;
    const request: DatasetQueryRequest =
      "choiceId" in ask || "followUpId" in ask
        ? { conversationId: known ?? "", ...ask }
        : "viewId" in ask
          ? { datasetId, ...ask }
          : {
              ...{ datasetId, ...ask },
              ...(known && { conversationId: known }),
              // "This" can be the way the page is arranged.
              ...("text" in ask && page.view && { view: page.view }),
              ...("text" in ask && page.situation && { situation: page.situation }),
            };
    try {
      const response = await apiPost(
        "/api/datasets/query",
        request,
        DatasetQueryResponseSchema,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      conversationId.current = response.conversationId;
      update(id, { phase: "answered", response });
      if (response.kind === "answer") setSelected(null);
      if (response.kind === "focus") {
        // What is spoken of is the page, and not the answer that may stand in front of it.
        if (response.intent || response.about === "saved") setSelected(NONE);
        page.onFocus?.(response);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const problem = problemOf(error, known !== undefined);
      // The next question begins a new one.
      if (problem.kind === "ended") conversationId.current = undefined;
      update(id, { phase: "failed", problem });
    }
  }

  const isThinking = turns.at(-1)?.reply.phase === "thinking";

  function add(text: string, ask: Ask) {
    const turn = { id: nextId.current++, text, ask };
    setTurns((current) => [...current, { ...turn, reply: { phase: "thinking" } }]);
    void run(turn);
  }

  return {
    draft,
    setDraft,
    turns,
    isThinking,
    send: (value: string, heard?: Heard) => {
      const text = value.trim();
      if (!text || isThinking) return;
      setDraft("");
      add(text, { text, ...(heard && { heard }) });
    },
    /** Runs a question that the server has suggested. Only its ID is sent. */
    suggest: ({ id, text }: { id: string; text: string }) => {
      if (!isThinking) add(text, { suggestionId: id });
    },
    pick: (questionId: string, choice: { id: string; label: string }) => {
      if (!isThinking) add(choice.label, { questionId, choiceId: choice.id });
    },
    /** Goes on from an answer. Only IDs are sent, and no model is asked. */
    follow: (answerId: string, { id, text }: { id: string; text: string }) => {
      if (!isThinking) add(text, { answerId, followUpId: id });
    },
    retry: (turn: DataTurn) => {
      update(turn.id, { phase: "thinking" });
      void run(turn);
    },
    stop: () => {
      active.current?.abort();
      const last = turns.at(-1);
      if (last?.reply.phase !== "thinking") return;
      setTurns((current) => current.filter(({ id }) => id !== last.id));
      if ("text" in last.ask) setDraft(last.text);
    },
    restart: () => {
      active.current?.abort();
      conversationId.current = undefined;
      setTurns([]);
      setSelected(null);
    },
    show: setSelected,
    settled,
    settle: (proposalId: string, outcome: Settled) =>
      setSettled((known) => ({ ...known, [proposalId]: outcome })),
    /** Back to the overview. The conversation stays. */
    hide: () => setSelected(NONE),
    shown: shownAnswer(turns, selected),
  };
}

/** No turn has this number. */
const NONE = 0;

export type DataConversation = ReturnType<typeof useDataConversation>;

export interface ShownAnswer {
  turnId: number;
  /** The words that it answers. After a choice, those before it. */
  question: string;
  answer: DatasetAnswer;
  /** The same in sentences, in both languages, and the language of the question. */
  told: AnswerText;
  language: "en" | "ar" | undefined;
  /** Why it looks another way than usual, if the person is in a situation that they have told about. */
  situation: { id: string; text: Phrase } | undefined;
  displays: DatasetDisplay[];
  /** For keeping it. The server knows what these stand for. */
  conversationId: string;
  answerId: string;
}

function shownAnswer(turns: readonly DataTurn[], selected: number | null): ShownAnswer | null {
  const index = turns.findLastIndex(
    ({ id, reply }) =>
      reply.phase === "answered" &&
      reply.response.kind === "answer" &&
      (selected === null || id === selected),
  );
  const turn = turns[index];
  if (turn?.reply.phase !== "answered" || turn.reply.response.kind !== "answer") return null;
  const asked = turns.slice(0, index + 1).findLast(({ ask }) => isWholeQuestion(ask));
  const { conversationId, answerId, displays, told, language, followUps, situation, ...answer } =
    turn.reply.response;
  void followUps;
  const question = asked?.text ?? turn.text;
  return {
    ...{ turnId: turn.id, question, answer, told, language, displays, conversationId, answerId },
    situation,
  };
}
