import type { ViewSpec } from "@myside/contracts";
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

type Sort = NonNullable<ViewSpec["sort"]>;
/**
 * Every order by what it puts first. In the contract "asc" stands for the fullest batch first, and for the earliest or the urgent one. Nobody can guess
 * that, and a real model sometimes took "desc" for the fullest first, so it never sees a direction.
 */
const ORDERS = {
  urgent_first: { field: "priority", direction: "asc" },
  urgent_last: { field: "priority", direction: "desc" },
  earliest_due_first: { field: "pickup", direction: "asc" },
  latest_due_first: { field: "pickup", direction: "desc" },
  fewest_left_first: { field: "baked", direction: "asc" },
  most_left_first: { field: "baked", direction: "desc" },
  fullest_first: { field: "filled", direction: "asc" },
  emptiest_first: { field: "filled", direction: "desc" },
} as const satisfies Record<string, Sort>;
export type OrderName = keyof typeof ORDERS;
const orderNames = Object.keys(ORDERS) as OrderName[];

/** What an order of the contract is called for the model. */
export const orderName = ({ field, direction }: Sort): OrderName | undefined =>
  orderNames.find((name) => ORDERS[name].field === field && ORDERS[name].direction === direction);
const isOrderName = (value: unknown): value is OrderName =>
  typeof value === "string" && Object.hasOwn(ORDERS, value);

/** An order, or the part of a schema that describes one, by its names. Undefined for everything else. */
function plainOrder(value: object): unknown {
  const { field, direction, properties } = value as Record<string, unknown>;
  if (typeof field === "string" && typeof direction === "string")
    return orderName({ field, direction } as Sort);
  const inside = properties as
    Record<"field" | "direction", { enum?: unknown[]; const?: unknown } | undefined> | undefined;
  if (!inside?.field || !inside.direction) return undefined;
  const allowed = ({ enum: several, const: one }: { enum?: unknown[]; const?: unknown }) =>
    several ?? [one];
  const [fields, directions] = [allowed(inside.field), allowed(inside.direction)];
  const names = orderNames.filter(
    (name) => fields.includes(ORDERS[name].field) && directions.includes(ORDERS[name].direction),
  );
  const { description } = value as { description?: unknown };
  return names.length > 0
    ? { type: "string", enum: names, ...(description !== undefined && { description }) }
    : undefined;
}

/** Where the words of a person, or of the model itself, stand. They are never touched, whatever they are. */
const SAID = new Set(["text", "words", "when", "question", "choices", "owner", "message"]);

/** Renames keys, values that are exactly one of the names, and orders. */
function rename(value: unknown, names: ReadonlyMap<string, string>): unknown {
  if (names === toContract && isOrderName(value)) return { ...ORDERS[value] };
  if (typeof value === "string") return names.get(value) ?? value;
  if (Array.isArray(value)) return value.map((one) => rename(one, names));
  if (typeof value !== "object" || value === null) return value;
  const order = names === toModel ? plainOrder(value) : undefined;
  if (order !== undefined) return order;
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
  if (error !== "invalid_input" || typeof message !== "string") return rename(observation, toModel);
  const plain = message.replace(anyName, plainName);
  // The schema of the contract speaks of a field and a direction there.
  return {
    error,
    message: /\bsort\b/.test(plain)
      ? `${plain}\nAn order is one of these names: ${orderNames.join(", ")}.`
      : plain,
  };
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
