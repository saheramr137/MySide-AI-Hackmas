import {
  FunctionCallingConfigMode,
  GoogleGenAI,
  type Content,
  type FunctionCall,
} from "@google/genai";
import { z } from "zod";
import { GEMINI_URL } from "../../config/env.js";
import {
  ModelError,
  type AgentModel,
  type ModelRequest,
  type Step,
} from "../../modules/agent/workflow.js";

/** Stable, and supports function calling. `gemini-3.8-flash` is the stronger candidate. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/** Includes the model's thinking. */
const MAX_OUTPUT_TOKENS = 4096;

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  /** Google itself, or a Sprites connector, which adds the key on the way. Checked by `loadEnv`. */
  baseUrl?: string;
  apiVersion?: string;
  /** Replaces the network in tests. */
  fetch?: typeof globalThis.fetch;
}

/** Gemini as an `AgentModel`. It chooses tools with native function calling and runs none itself. */
export function createGeminiModel(options: GeminiOptions): AgentModel {
  const { apiKey, model = DEFAULT_GEMINI_MODEL, fetch = globalThis.fetch } = options;
  const { baseUrl = GEMINI_URL, apiVersion = "v1" } = options;
  // Both are always given, because the SDK would otherwise read them from the environment, where nobody has checked them.
  const httpOptions = { baseUrl, apiVersion };
  const trusted = `${baseUrl}/${apiVersion}/`;
  // Without `retryOptions` the SDK sends every request once. The workflow decides about retries, because
  // only it knows the budget and the deadline.
  const client = new GoogleGenAI({ apiKey, vertexai: false, httpOptions });

  return async ({ instructions, task, tools, steps, signal }: ModelRequest) => {
    const exchange: Exchange = { sent: false };
    const response = await client.models
      .generateContent({
        model,
        contents: toContents(task, steps),
        config: {
          systemInstruction: instructions,
          tools: [
            {
              functionDeclarations: tools.map(({ name, description, inputSchema }) => ({
                name,
                description,
                parametersJsonSchema: toGeminiSchema(inputSchema),
              })),
            },
          ],
          toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } },
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          abortSignal: signal,
          httpOptions: { fetch: observed(fetch, trusted, exchange) },
        },
      })
      .catch(() => {
        // The SDK's error repeats what the provider answered, so it is dropped here.
        throw toModelError(exchange);
      });

    const content = response.candidates?.[0]?.content;
    const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount } =
      response.usageMetadata ?? {};
    return {
      calls: functionCallsOf(content).map(({ name = "", args = {} }) => ({
        tool: name,
        input: args,
      })),
      // Kept whole: the thought signatures in its parts must return unchanged and in place.
      providerState: content?.parts?.length ? content : undefined,
      usage: {
        inputTokens: promptTokenCount ?? 0,
        outputTokens: (candidatesTokenCount ?? 0) + (thoughtsTokenCount ?? 0),
      },
    };
  };
}

function functionCallsOf(content: Content | undefined): FunctionCall[] {
  return (content?.parts ?? []).flatMap(({ functionCall }) => functionCall ?? []);
}

/** The conversation so far: the task, then each reply exactly as it came, followed by its results. */
function toContents(task: unknown, steps: readonly Step[]): Content[] {
  return [
    { role: "user", parts: [{ text: JSON.stringify(task) }] },
    ...steps.flatMap(({ providerState, observations }) => {
      const reply = providerState as Content | undefined;
      const calls = functionCallsOf(reply);
      const results: Content = {
        role: "user",
        parts:
          calls.length > 0
            ? calls.map(({ id, name }, index) => ({
                functionResponse: { id, name, response: { output: observations[index] } },
              }))
            : observations.map((observation) => ({ text: JSON.stringify(observation) })),
      };
      return reply ? [reply, results] : [results];
    }),
  ];
}

/**
 * Gemini documents `anyOf` and `enum`, but not `const` or `$schema`, and ignores text lengths. This only
 * guides the model: its answer is still validated by the original Zod schema.
 */
export function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (typeof schema !== "object" || schema === null) return schema;
  return Object.fromEntries(
    Object.entries(schema).flatMap(([key, value]) => {
      if (key === "$schema" || key === "minLength" || key === "maxLength") return [];
      if (key === "const") return [["enum", [value]]];
      return [[key === "oneOf" ? "anyOf" : key, toGeminiSchema(value)]];
    }),
  );
}

/** What happened to one request. Kept only until its error is classified. */
interface Exchange {
  sent: boolean;
  response?: { ok: boolean; status: number; retryAfter: string | null; body: string };
}

/**
 * Notes the status and headers, which the SDK's errors leave out. The body is read here, so that a
 * connection lost halfway counts as a network failure and not as an invalid response.
 */
function observed(
  fetch: typeof globalThis.fetch,
  trusted: string,
  exchange: Exchange,
): typeof globalThis.fetch {
  return async (input, init) => {
    // The SDK joins the address, the version and the model as text. This is what they came to: no name, question or fragment,
    // and nothing that leads out of the checked address again.
    const { href, origin, pathname } = new URL(input instanceof Request ? input.url : input);
    if (href !== origin + pathname || !href.startsWith(trusted)) {
      throw new Error("Not the address of Gemini");
    }
    exchange.sent = true;
    // Following a redirect would take the key and the question along. It is an answer like any other, and not a good one.
    const response = await fetch(input, { ...init, redirect: "manual" });
    const body = await response.text();
    const { ok, status, headers } = response;
    exchange.response = { ok, status, retryAfter: headers.get("retry-after"), body };
    return new Response(body, response);
  };
}

/** The parts of Google's error details that decide what to do. Its texts are not read. */
const ErrorSchema = z.object({
  error: z.object({
    details: z.array(
      z.object({
        reason: z.string().optional(),
        retryDelay: z.string().optional(),
        violations: z.array(z.object({ quotaId: z.string().optional() })).optional(),
      }),
    ),
  }),
});

function toModelError({ sent, response }: Exchange): ModelError {
  if (!sent) return new ModelError("unknown");
  if (!response) return new ModelError("network");
  const { ok, status } = response;
  if (ok) return new ModelError("invalid_response", { status });

  const details = detailsOf(response.body);
  const isKeyInvalid = details.some(({ reason }) => reason === "API_KEY_INVALID");
  if (status === 401 || status === 403 || isKeyInvalid) {
    return new ModelError("authentication", { status });
  }
  const waits = [
    fromHeader(response.retryAfter),
    ...details.map(({ retryDelay }) => fromSeconds(retryDelay?.replace(/s$/, ""))),
  ].filter((wait) => wait !== undefined);
  const about = { status, ...(waits.length > 0 && { retryAfterMs: Math.max(...waits) }) };

  if (status === 429) {
    // Named like "GenerateRequestsPerDayPerProjectPerModel-FreeTier".
    const isDaily = details.some(({ violations = [] }) =>
      violations.some(({ quotaId = "" }) => /per_?day/i.test(quotaId)),
    );
    return new ModelError(isDaily ? "quota_exhausted" : "rate_limited", about);
  }
  if (status === 408 || status === 504) return new ModelError("timeout", about);
  if (status >= 500) return new ModelError("server_error", about);
  return new ModelError(status >= 400 ? "invalid_request" : "unknown", about);
}

function detailsOf(body: string) {
  try {
    return ErrorSchema.safeParse(JSON.parse(body)).data?.error.details ?? [];
  } catch {
    return [];
  }
}

/** Retry-After is a number of seconds or a date. */
function fromHeader(value: string | null): number | undefined {
  if (value === null) return undefined;
  const until = Date.parse(value);
  return fromSeconds(value) ?? (Number.isNaN(until) ? undefined : Math.max(0, until - Date.now()));
}

const fromSeconds = (value: string | undefined): number | undefined =>
  value !== undefined && /^\d+(\.\d+)?$/.test(value) ? Math.ceil(Number(value) * 1_000) : undefined;
