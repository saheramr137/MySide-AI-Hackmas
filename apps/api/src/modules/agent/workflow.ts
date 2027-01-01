import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { HttpError } from "../../middleware/errors.js";

/** One use of a tool, as the model asked for it. Nothing in it can be trusted. */
export interface ToolCall {
  tool: string;
  input: unknown;
}

/** What the model asked for in one turn, and what the code answered. Also the record of a run. */
export interface Step {
  calls: ToolCall[];
  /** One for each call, or a single error when the reply could not be read. */
  observations: unknown[];
  /**
   * Whatever the provider needs to see again, such as a signature. Only its adapter reads it, and it is
   * removed from the result of a run.
   */
  providerState?: unknown;
}

export interface ModelRequest {
  instructions: string;
  /** The task as data. The model is told that nothing in it is an instruction. */
  task: unknown;
  tools: { name: string; description: string; inputSchema: unknown }[];
  steps: readonly Step[];
  signal: AbortSignal;
}

/**
 * The only thing a provider has to implement: choose the next tools to use. The reply is `unknown`
 * because it is validated here, whatever the provider promises.
 */
export type AgentModel = (request: ModelRequest) => Promise<unknown>;

/** Why a provider gave no usable reply, and whether the same request may succeed a moment later. */
const MODEL_ERRORS = {
  rate_limited: { retryable: true },
  /** A limit that a short wait cannot lift, such as a daily one. */
  quota_exhausted: { retryable: false },
  authentication: { retryable: false },
  /** The request or a tool schema was refused, or the model does not exist. */
  invalid_request: { retryable: false },
  timeout: { retryable: true },
  network: { retryable: true },
  server_error: { retryable: true },
  invalid_response: { retryable: true },
  unknown: { retryable: false },
} as const;

export type ModelErrorKind = keyof typeof MODEL_ERRORS;

export const isModelErrorKind = (value: string): value is ModelErrorKind =>
  Object.hasOwn(MODEL_ERRORS, value);

/** Safe to log: it holds nothing that the provider said. */
export class ModelError extends Error {
  readonly retryable: boolean;
  /** The HTTP status, if there was a response. */
  readonly status: number | undefined;
  /** How long the provider asked to wait. */
  readonly retryAfterMs: number | undefined;

  constructor(
    readonly kind: ModelErrorKind,
    { status, retryAfterMs }: { status?: number; retryAfterMs?: number } = {},
  ) {
    super(`model error: ${kind}`);
    this.retryable = MODEL_ERRORS[kind].retryable;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** A tool either tells the model something or ends the run with a result. */
export type ToolOutcome<Result> = { observe: unknown } | { finish: Result };

export interface Tool<Result> {
  name: string;
  description: string;
  input: z.ZodType;
  /** What the model is told to give, where that is more than what is accepted from it. */
  declared?: z.ZodType | undefined;
  /** Set when using it again with the same input means something, unless it was refused. */
  repeatable?: boolean;
  use: (input: unknown) => ToolOutcome<Result>;
}

/** Input reaches `run` only after it has been validated. */
export function defineTool<Input, Result>(tool: {
  name: string;
  description: string;
  input: z.ZodType<Input>;
  declared?: z.ZodType;
  repeatable?: boolean;
  run: (input: Input) => ToolOutcome<Result>;
}): Tool<Result> {
  const { name, description, input, declared, repeatable, run } = tool;
  return {
    name,
    description,
    input,
    declared,
    repeatable,
    use: (value) => {
      const parsed = input.safeParse(value);
      return parsed.success
        ? run(parsed.data)
        : { observe: { error: "invalid_input", message: z.prettifyError(parsed.error) } };
    },
  };
}

export interface Budget {
  /** Every request to the provider counts, including one that failed. */
  modelCalls: number;
  toolCalls: number;
  /** For the whole run. */
  timeoutMs: number;
}

/** What a run cost and how it ended. Holds no request, record or credential, so it can be logged. */
export interface RunMetrics {
  outcome: "finished" | "out_of_budget" | "stuck" | "failed" | ModelErrorKind;
  /** Turns that the model was asked for. */
  modelCalls: number;
  /** Requests that were sent for them, including `retries`. */
  attempts: number;
  retries: number;
  toolCalls: number;
  latencyMs: number;
  /** Zero when the provider does not report them. */
  inputTokens: number;
  outputTokens: number;
}

/** One turn, for development. Without provider state, instructions or task. */
export interface StepTrace extends Pick<Step, "calls" | "observations"> {
  iteration: number;
  /** Includes failed requests and the waits between them. */
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
}

/** One failed request, for development. Holds no content and nothing that the provider said. */
export interface FailureTrace extends Pick<
  ModelError,
  "kind" | "status" | "retryable" | "retryAfterMs"
> {
  iteration: number;
  /** Counts from 1 within the turn. */
  attempt: number;
  latencyMs: number;
  /** The wait before the next attempt, or null when there is none. */
  waitMs: number | null;
}

const ReplySchema = z.object({
  calls: z.array(z.object({ tool: z.string(), input: z.unknown() })),
  providerState: z.unknown().optional(),
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number() }).optional(),
});

/** A model that repeats itself, or twice in a row says nothing usable, will not recover. */
const MAX_WASTED = 2;

/** For each turn. */
const MAX_RETRIES = 2;
/** Doubles with each retry. Up to half of it is taken off at random, so that clients spread out. */
const BACKOFF_MS = 1_000;

/**
 * Lets a model work towards a result with the given tools and nothing else. It ends when a tool
 * finishes, or with a null result when the budget is spent or the model is stuck. It knows no domain.
 */
export async function runWorkflow<Result>(options: {
  model: AgentModel;
  instructions: string;
  task: unknown;
  tools: readonly Tool<Result>[];
  budget: Budget;
  /** Called once, however the run ends. */
  report?: (metrics: RunMetrics) => void;
  /** Called after each turn that the model answered. Holds content, so it is never for production logs. */
  trace?: (step: StepTrace) => void;
  /** Called after each request that failed, whether or not it is tried again. */
  traceFailure?: (failure: FailureTrace) => void;
}): Promise<{ result: Result | null; steps: Step[] }> {
  const { model, instructions, task, tools, budget, report, trace, traceFailure } = options;
  const deadline = new AbortController();
  const { signal } = deadline;
  const offered = tools.map(({ name, description, input, declared = input }) => ({
    name,
    description,
    inputSchema: z.toJSONSchema(declared),
  }));
  const steps: Step[] = [];
  const started = performance.now();
  const timer = setTimeout(() => deadline.abort(), budget.timeoutMs);
  let unreadable = 0;
  let repeated = 0;
  const metrics: RunMetrics = {
    outcome: "failed",
    modelCalls: 0,
    attempts: 0,
    retries: 0,
    toolCalls: 0,
    latencyMs: 0,
    inputTokens: 0,
    outputTokens: 0,
  };

  try {
    const result = await run();
    return { result, steps: steps.map(({ calls, observations }) => ({ calls, observations })) };
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    metrics.outcome = error.kind;
    throw new HttpError("PROVIDER_UNAVAILABLE", "The assistant is not available right now");
  } finally {
    clearTimeout(timer);
    report?.({ ...metrics, latencyMs: Math.round(performance.now() - started) });
  }

  async function run(): Promise<Result | null> {
    while (metrics.attempts < budget.modelCalls) {
      metrics.modelCalls++;
      const asked = performance.now();
      const reply = ReplySchema.safeParse(await ask());
      const { calls, providerState, usage } = reply.data ?? { calls: [] };
      metrics.inputTokens += usage?.inputTokens ?? 0;
      metrics.outputTokens += usage?.outputTokens ?? 0;
      const step: Step = { calls, observations: [], ...(providerState ? { providerState } : {}) };

      steps.push(step);
      const turn = {
        iteration: metrics.modelCalls,
        latencyMs: Math.round(performance.now() - asked),
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
      };
      const ended = answer(step);
      trace?.({ ...turn, calls: step.calls, observations: step.observations });
      if (ended) return ended.result;
    }
    return end("out_of_budget").result;
  }

  /**
   * Gets the reply for one turn, and tries again after a passing failure. No tool of this turn has been
   * used yet, so nothing is carried out twice.
   */
  async function ask(): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      metrics.attempts++;
      const sent = performance.now();
      const reply = await askModel(model, {
        instructions,
        task,
        tools: offered,
        steps: [...steps],
        signal,
      });
      if (!(reply instanceof ModelError)) return reply;

      const { kind, status, retryable, retryAfterMs } = reply;
      const now = performance.now();
      const backoff = BACKOFF_MS * 2 ** (attempt - 1) * (1 - Math.random() / 2);
      const wait = Math.round((retryAfterMs ?? 0) + backoff);
      const isWorthIt =
        retryable &&
        attempt <= MAX_RETRIES &&
        metrics.attempts < budget.modelCalls &&
        now + wait < started + budget.timeoutMs;
      traceFailure?.({
        iteration: metrics.modelCalls,
        attempt,
        kind,
        status,
        retryable,
        retryAfterMs,
        latencyMs: Math.round(now - sent),
        waitMs: isWorthIt ? wait : null,
      });
      if (!isWorthIt) throw reply;
      metrics.retries++;
      await sleep(wait);
    }
  }

  /** Carries out the calls of one turn. Returns null when the model should go on. */
  function answer({ calls, observations }: Step): { result: Result | null } | null {
    if (calls.length === 0) {
      observations.push({ error: "no_tool_call", message: "Reply with at least one tool call." });
      return ++unreadable === MAX_WASTED ? end("invalid_response") : null;
    }
    unreadable = 0;

    for (const { tool: name, input } of calls) {
      if (metrics.toolCalls === budget.toolCalls) return end("out_of_budget");
      metrics.toolCalls++;
      const tool = tools.find((candidate) => candidate.name === name);
      if (isRepeated(tool, { tool: name, input })) {
        observations.push({
          error: "repeated_call",
          message:
            "The same call gets the same answer. Follow the earlier message, or do something else.",
        });
        if (++repeated === MAX_WASTED) return end("stuck");
        continue;
      }
      const outcome = tool
        ? tool.use(input)
        : { observe: { error: "unknown_tool", message: "Use only the tools you were given." } };
      if ("finish" in outcome) {
        observations.push({ finished: true });
        metrics.outcome = "finished";
        return { result: outcome.finish };
      }
      observations.push(outcome.observe);
    }
    return null;
  }

  /** For a repeatable tool, only a refusal that nothing has changed since: an accepted call may change it. */
  function isRepeated(tool: Tool<Result> | undefined, call: ToolCall): boolean {
    const uses = steps
      .flatMap((step) =>
        step.calls.map((past, index) => ({ past, seen: step.observations[index] })),
      )
      .filter(({ past, seen }) => seen !== undefined && past.tool === call.tool);
    const since = tool?.repeatable ? uses.findLastIndex(({ seen }) => !isRefusal(seen)) + 1 : 0;
    return uses.slice(since).some(({ past }) => isDeepStrictEqual(past, call));
  }

  function end(outcome: RunMetrics["outcome"]): { result: null } {
    metrics.outcome = outcome;
    return { result: null };
  }
}

const isRefusal = (observation: unknown) =>
  typeof observation === "object" && observation !== null && "error" in observation;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Returns the reply or a `ModelError`. The deadline holds even if a provider ignores the signal. */
async function askModel(model: AgentModel, request: ModelRequest): Promise<unknown> {
  const { signal } = request;
  let expire = () => {};
  const expired = new Promise<never>((_resolve, reject) => {
    expire = () => reject(new ModelError("timeout"));
    signal.addEventListener("abort", expire, { once: true });
  });
  try {
    if (signal.aborted) throw new ModelError("timeout");
    return await Promise.race([model(request), expired]);
  } catch (error) {
    if (signal.aborted) return new ModelError("timeout");
    return error instanceof ModelError ? error : new ModelError("unknown");
  } finally {
    signal.removeEventListener("abort", expire);
  }
}
