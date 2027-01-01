import { ViewSpecSchema, type ViewSpec } from "@myside/contracts";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { quotes } from "./wording.js";
import type { Doubt, Rejection, Sources } from "./workspaces.js";

/*
 * What a request changes in the view in use. The model names only the parts that change, and the code builds the
 * view: what is left out stays exactly as it is, also a part that the view does not have. Leaving something out
 * and removing it are therefore different things, and a default or a preference can never slip in.
 */

/** One part with its new value, and the person's words that ask for it. */
interface Change {
  to: unknown;
  words: string;
}
const PARTS = ["source", "layout", "fields", "sort", "capacity", "visibility"] as const;
type Part = (typeof PARTS)[number];
export type Changes = Partial<Record<Part, Change>>;

type Source = ViewSpec["source"];
const TraysSchema = ViewSpecSchema.options[2];
const [AllTrays, FullTrays] = TraysSchema.shape.visibility.options;

const asOne = (schemas: readonly z.ZodType[]): z.ZodType => {
  const [first, ...rest] = schemas;
  if (!first) throw new Error("no source is given");
  return rest.length === 0 ? first : z.union([first, ...rest]);
};

/** The changes that views of these sources allow, taken from the canonical schema. */
export function changesOf(sources: readonly Source[]): z.ZodType<Changes> {
  const shapes = ViewSpecSchema.options
    .filter((option) => sources.includes(option.shape.source.value))
    .map((option) => option.shape);
  const change = (to: z.ZodType, about: string) =>
    z
      .strictObject({
        to: to.describe(about),
        words: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe("The person's exact words that ask for this change, and no others."),
      })
      .optional();
  const minutes = FullTrays.shape.keepPickupsWithinMinutes;
  return z.strictObject({
    ...(sources.length > 1 && {
      source: change(z.enum(sources), "Other records. Then also give what a view of them needs."),
    }),
    layout: change(asOne(shapes.slice(0, 1).map(({ layout }) => layout)), "The new layout."),
    fields: change(asOne(shapes.map(({ fields }) => fields)), "All details to show from now on."),
    sort: change(
      asOne(shapes.map(({ sort }) => sort.unwrap())).nullable(),
      "The new order. Null removes it, for someone who wants no sorting.",
    ),
    ...(sources.includes("trays") && {
      capacity: change(TraysSchema.shape.capacity, "Only if the person gives another capacity."),
      visibility: change(
        z.union([
          AllTrays,
          FullTrays.extend({
            keepPickupsWithinMinutes: minutes
              .unwrap()
              .nullable()
              .optional()
              .describe("Left out, an exception in use stays. Null removes it."),
          }),
        ]),
        "Which batches are shown.",
      ),
    }),
  }) as z.ZodType<Changes>;
}

/** The view with these changes. Other records have other parts, so then only the layout stays. */
export function applyChanges(base: ViewSpec, changes: Changes): ViewSpec | Rejection {
  const source = changes.source?.to ?? base.source;
  const start: Record<string, unknown> =
    source === base.source ? { ...base } : { schemaVersion: 1, source, layout: base.layout };
  for (const part of PARTS) {
    const change = changes[part];
    if (!change || part === "source") continue;
    start[part] = part === "visibility" ? visibilityOf(start[part], change.to) : change.to;
  }
  const { data, error } = ViewSpecSchema.safeParse(
    Object.fromEntries(
      Object.entries(start).filter(([, value]) => value !== null && value !== undefined),
    ),
  );
  return data ?? { error: "invalid_input", message: z.prettifyError(error) };
}

/** The exception for what is due is a part of its own: it stays unless it is changed or removed. */
function visibilityOf(before: unknown, to: unknown): unknown {
  type Given = { rule: string; keepPickupsWithinMinutes?: number | null };
  const { rule, ...given } = to as Given;
  const earlier = before as Given | undefined;
  const { keepPickupsWithinMinutes: minutes } =
    "keepPickupsWithinMinutes" in given || earlier?.rule !== rule ? given : earlier;
  return { rule, ...(typeof minutes === "number" && { keepPickupsWithinMinutes: minutes }) };
}

/**
 * Checks the changes against what was said. The model has to show the words for each: words that nobody said
 * are refused, and the same words for two changes are doubted, because a real wish seldom is two at once. After a
 * question, an answer alone may miss what the request before it asked for.
 */
export function* findUngrounded(
  base: ViewSpec,
  view: ViewSpec,
  changes: Changes,
  { request, followUp }: Sources,
): Generator<Rejection | Doubt> {
  const said = [request, ...(followUp ? [followUp.request, followUp.question] : [])];
  const isNew = (part: Part) =>
    !isDeepStrictEqual(
      (view as Record<string, unknown>)[part],
      (base as Record<string, unknown>)[part],
    );
  const made = PARTS.flatMap((part) => {
    const change = changes[part];
    return change && isNew(part) ? [{ part, words: change.words }] : [];
  });

  const unsaid = made.filter(({ words }) => !said.some((text) => quotes(text, words)));
  if (unsaid.length > 0) {
    yield {
      error: "words_not_found",
      message: `The person did not say the "words" that you give for ${namesOf(unsaid)}. Copy them exactly from the conversation. If there are none, leave that change out.`,
    };
  }
  // Going over to other records changes several parts for one reason.
  const shared = made.filter((one) =>
    made.some((other) => other !== one && quotes(one.words, other.words)),
  );
  if (shared.length > 0 && view.source === base.source) {
    yield {
      confirm: "words_shared",
      message: `You give the same words for ${namesOf(made)}. Do they ask for each of these changes? Leave out what they do not ask for: it stays as it is. If they ask for all, repeat this call.`,
    };
  }
  if (followUp && !made.some(({ words }) => quotes(followUp.request, words))) {
    yield {
      confirm: "earlier_request_unused",
      message: `None of these changes comes from the earlier request: ${JSON.stringify(followUp.request)}. Add what it asks for and the answer does not take back, also if something is to be removed. If that is nothing, repeat this call.`,
    };
  }
}

const namesOf = (parts: readonly { part: Part }[]) => parts.map(({ part }) => part).join(" and ");
