import type { AgentModel, ModelRequest } from "./workflow.js";

/*
 * What the model reads and writes in place of some names of the contract. Those names are in saved views, previews, settings and
 * accounts of existing databases, from a time when MySide showed one kind of business, so they stay as they are. A model would
 * take their meaning into its answers and questions, so it never sees them.
 */
const NAMES = {
  trays: "batches",
  full_trays_only: "full_batches_only",
  keepPickupsWithinMinutes: "keepDueWithinMinutes",
  pickup: "due",
  pickupTime: "dueTime",
  baked: "completed",
  cookies: "units",
  ovenCapacity: "batchCapacity",
  exceeds_oven_capacity: "exceeds_batch_capacity",
  baker: "team_operator",
} as const;

const toModel = new Map<string, string>(Object.entries(NAMES));
const toContract = new Map([...toModel].map(([name, plain]) => [plain, name]));
const anyName = new RegExp(`\\b(?:${[...toModel.keys()].join("|")})\\b`, "g");

/** What a name of the contract is called in a text for the model. */
export const plainName = (name: string): string => toModel.get(name) ?? name;

/** Where the words of a person, or of the model itself, stand. They are never touched, whatever they are. */
const SAID = new Set(["text", "words", "when", "question", "choices", "owner", "message"]);

/** Renames keys, and values that are exactly one of the names. */
function rename(value: unknown, names: ReadonlyMap<string, string>): unknown {
  if (typeof value === "string") return names.get(value) ?? value;
  if (Array.isArray(value)) return value.map((one) => rename(one, names));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inside]) => [
      names.get(key) ?? key,
      SAID.has(key) ? inside : rename(inside, names),
    ]),
  );
}

/** What a schema says about invalid input names its parts. Every other message is written for the model already. */
function renameObservation(observation: unknown): unknown {
  const { error, message } = (observation ?? {}) as { error?: unknown; message?: unknown };
  return error === "invalid_input" && typeof message === "string"
    ? { error, message: message.replace(anyName, plainName) }
    : rename(observation, toModel);
}

const forModel = (request: ModelRequest): ModelRequest => ({
  ...request,
  task: rename(request.task, toModel),
  tools: request.tools.map((tool) => ({
    ...tool,
    inputSchema: rename(tool.inputSchema, toModel),
  })),
  steps: request.steps.map((step) => ({
    ...step,
    calls: step.calls.map((call) => ({ ...call, input: rename(call.input, toModel) })),
    observations: step.observations.map(renameObservation),
  })),
});

/** The same model, which knows only the plain names. Its reply is as untrusted as before, and validated after this. */
export const withPlainNames =
  (model: AgentModel): AgentModel =>
  async (request) => {
    const reply = await model(forModel(request));
    const { calls } = (reply ?? {}) as { calls?: unknown };
    if (!Array.isArray(calls)) return reply;
    return {
      ...(reply as object),
      calls: calls.map((call: unknown) =>
        typeof call === "object" && call !== null && "input" in call
          ? { ...call, input: rename(call.input, toContract) }
          : call,
      ),
    };
  };
