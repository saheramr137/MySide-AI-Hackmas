import { randomUUID } from "node:crypto";
import type {
  ChangeFocusRequest,
  ClearFocusRequest,
  ConfirmFocusRequest,
  CoverageFocusRequest,
  FocusContent,
  FocusList,
  FocusProposal,
  FocusResponse,
  FocusView,
  Phrase,
  ProposeFocusRequest,
  ProposeFocusResponse,
} from "@myside/contracts";
import { transaction, type Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetPerson } from "../dataset-api/analysis.js";
import { isolated } from "../dataset-api/answer-words.js";
import {
  findConversation,
  saveConversation,
  type Conversation,
  type OpenProposal,
} from "../dataset-api/conversations.js";
import { conversationFor, withoutOpen } from "../dataset-api/query.service.js";
import { findDataset, listDatasets, type FoundDataset } from "../dataset-api/store.js";
import { daysLater } from "../datasets/calendar.js";
import { recordsThrough, type Desk, type Remembered } from "./desk.js";
import {
  canBeWatched,
  dateIn,
  describeFocus,
  effectOf,
  fieldOf,
  isUsable,
  problemOf,
  unitOf,
} from "./measures.js";
import { coverageQuestion, makePage } from "./page.js";
import { periodAround } from "./periods.js";
import { deskFor, itemOf, toResponse, type Briefings } from "./pages.js";
import { scopeOf } from "./contrast.js";
import {
  changeFocus,
  clearFocus,
  forgetFocus,
  keepFocus,
  keepWatch,
  listFocus,
  replacedBy,
  type StoredContent,
  type StoredFocus,
} from "./store.js";
import { inSituation, isSituation, mayBeCopied, reasonOf } from "./situations.js";
import { seenWatch, startWatch } from "./watching.js";

/*
 * What MySide knows about a person. Nothing is stored before they have confirmed it, whoever understood them: the code, a model or a form. Who they
 * are, what they may see and which version of the data it is are decided again for every request.
 */

export function focusOf(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  datasetId: string,
  /** The situation that they are in. One that is forgotten meanwhile changes nothing. */
  situationId?: string,
): FocusResponse {
  const found = findDataset(db, person, datasetId);
  const known = listFocus(db, person, datasetId);
  const now = known.filter(isSituation).find(({ id }) => id === situationId) ?? null;
  const response = toResponse(
    found,
    briefings.of(found, now),
    known,
    false,
    inSituation(known, now),
  );
  if (!now) return response;
  const reason = reasonOf(now);
  const { layout } = response;
  const isFollowed = layout.preferred !== null && layout.view === layout.preferred;
  return {
    ...response,
    layout: { ...layout, because: isFollowed ? reason : layout.because },
    situation: { id: now.id, when: now.content.when, text: describeFocus(now.content) },
  };
}

/** Everything that is remembered, also about data that is not open to this person any more. Of that nothing but its kind is said. */
export function allFocus(db: Database, person: DatasetPerson): FocusList {
  const titles = new Map(listDatasets(db, person).map(({ id, title }) => [id, title]));
  return {
    items: listFocus(db, person).flatMap((one) =>
      one.datasetId !== null && !titles.has(one.datasetId)
        ? []
        : [itemOf(one, one.datasetId === null ? null : (titles.get(one.datasetId) ?? null))],
    ),
  };
}

/** Adds what only the server knows: the unit and the column of days that a rule was made with, and the version that it is watched from. */
function completed(
  desk: Desk,
  known: readonly Remembered[],
  { content, plan }: Pick<Remembered, "content" | "plan">,
): StoredContent {
  const { profile, version } = desk;
  const own = contentOf();
  const isDated = ["goal", "flag", "coverage"].includes(content.kind);
  const date = dateIn(profile)?.name ?? null;
  return {
    content: own,
    ...(plan !== undefined && { plan }),
    ...(isDated && { basis: { dateField: date } }),
    ...(canBeWatched(content) && { watch: startWatch(version) }),
    ...(content.kind === "situation" && !mayBeCopied(content.when, profile) && { isLocal: true }),
    ...(own.kind === "coverage" && {
      ...(own.open !== null && { openIn: version }),
      ...(own.through !== null &&
        date !== null && { counted: recordsThrough(desk, date, own.through) }),
    }),
  };

  function contentOf(): FocusContent {
    switch (content.kind) {
      case "goal":
        return { ...content, unit: unitOf(profile, content.measure) };
      case "flag":
        return { ...content, unit: unitOf(profile, { op: "sum", field: content.field }) };
      case "coverage": {
        const before = known.find((one) => one.content.kind === "coverage")?.content;
        const [through, open] =
          before?.kind === "coverage" ? [before.through, before.open] : [null, null];
        if (content.through !== null) {
          const last = through !== null && through > content.through ? through : content.through;
          return {
            ...{ kind: "coverage", through: last },
            open: content.open ?? (open !== null && open > last ? open : null),
          };
        }
        // Whoever calls a period incomplete takes back what they have said about it before.
        const { open: end } = content;
        if (end === null || through === null || through < end) return { ...content, through };
        const start = daysLater(periodAround(end, scopeOf(desk).every).from, -1);
        return { ...content, through: start };
      }
      default:
        return content;
    }
  }
}

/** What would be remembered after a yes, beside what is already. For a preview, and for what a proposal says about itself. */
function withProposed(
  desk: Desk,
  known: readonly StoredFocus[],
  { action, items }: Pick<OpenProposal, "action" | "items">,
  coverage: StoredContent | null,
): StoredFocus[] {
  if (action === "forget") return known.filter(({ id }) => !items.some((one) => one.id === id));
  const added = [...items.map((one) => ({ id: one.id, own: completed(desk, known, one) }))];
  if (coverage) added.push({ id: "coverage", own: coverage });
  return added.reduce<StoredFocus[]>(
    (all, { id, own }) => {
      const before = replacedBy(own.content, all);
      return [
        ...all.filter((one) => one !== before),
        { ...own, id, version: 1, datasetId: null, said: null, confirmedAt: Date.now() },
      ];
    },
    [...known],
  );
}

/** What the person says about whether a period is all there. */
const coverageOf = (to: string, isComplete: boolean): FocusContent =>
  isComplete
    ? { kind: "coverage", through: to, open: null }
    : { kind: "coverage", through: null, open: to };

/** A proposal as the person sees it: what it says, what it changes, and what it still needs to know. */
export function proposalOf(
  desk: Desk,
  known: readonly StoredFocus[],
  proposal: OpenProposal,
  notes: readonly Phrase[],
  leftOut: readonly string[] = [],
): FocusProposal {
  const { proposalId, action, items, by = "rules" } = proposal;
  const next = withProposed(desk, known, proposal, null);
  const then = desk.withRules(next);
  const isDated = items.some(({ content }) => content.kind === "goal" || content.kind === "flag");
  const layout = action === "remember" ? makePage(then, next).layout : null;
  const opened = layout?.options.find(({ view }) => view === layout.view);
  return {
    ...{ proposalId, action },
    items: items.map(({ id, content }) => {
      const before = action === "remember" ? replacedBy(content, known) : undefined;
      const own = completed(desk, known, { content }).content;
      return {
        ...{ id, content: own },
        text: describeFocus(own, desk.profile),
        replaces: before ? describeFocus(before.content, desk.profile) : null,
      };
    }),
    effects:
      action === "forget"
        ? [
            {
              en: "Your page and your answers stop using it. Your data and the views that you saved stay.",
              ar: "صفحتك وإجاباتك هتبطل تستخدمه. بياناتك والعروض اللي حفظتها هتفضل.",
            },
          ]
        : [
            ...items.map(({ content }) => effectOf(content, desk.profile)),
            ...(opened &&
            !items.every(({ content }) => ["coverage", "situation"].includes(content.kind))
              ? [
                  {
                    en: `The page opens with: ${opened.reason.en}.`,
                    ar: `الصفحة هتفتح على: ${opened.reason.ar}.`,
                  },
                ]
              : []),
          ].filter((one, index, all) => all.findIndex(({ en }) => en === one.en) === index),
    asksCoverage: action === "remember" && isDated ? coverageQuestion(then) : null,
    notes: [...notes, ...averagesSaid()],
    ...(leftOut.length > 0 && { leftOut: [...leftOut] }),
    understoodBy: by,
  };

  /** A rate or a balance does not add up, so a goal for it is about the average. Nobody should have to find that out later. */
  function averagesSaid(): Phrase[] {
    return items.flatMap(({ content }) => {
      if (content.kind !== "goal" || content.measure.field === null) return [];
      const name = isolated(content.measure.field);
      if (content.measure.op === "avg") {
        return [
          {
            en: `${name} does not add up, so this is about its average.`,
            ar: `${name} مابيتجمعش، فده عن المتوسط بتاعه.`,
          },
        ];
      }
      return fieldOf(desk.profile, content.measure.field)?.repeats
        ? [
            {
              en: `This adds up ${name}. If its values say how much there was at one moment, such as a balance, choose its average under Edit.`,
              ar: `ده بيجمع ${name}. لو القيم بتقول كان فيه كام في لحظة معينة، زي الرصيد، اختار المتوسط من «تعديل».`,
            },
          ]
        : [];
    });
  }
}
/** Opens a proposal from a form, or one that the person has changed. */
export function proposeByHand(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  datasetId: string,
  { conversationId, contents }: ProposeFocusRequest,
): ProposeFocusResponse {
  const found = findDataset(db, person, datasetId);
  const conversation = conversationFor(db, person, datasetId, conversationId);
  briefings.countTry(person.userId);
  const known = listFocus(db, person, datasetId);
  const { desk } = deskFor(db, found, known);
  for (const content of contents) {
    if (["first_view", "watch"].includes(content.kind) || !isUsable(content, desk.profile)) {
      throw new HttpError("BAD_REQUEST", "This cannot be used with this data");
    }
  }
  const proposal: OpenProposal = {
    proposalId: randomUUID(),
    action: "remember",
    items: contents.map((content) => ({ id: randomUUID(), content })),
    said: "",
    by: "form",
    datasetVersion: desk.version,
  };
  const saved = saveConversation(db, person, { ...withoutOpen(conversation), proposal });
  return { conversationId: saved.id, proposal: proposalOf(desk, known, proposal, []) };
}

/** Finds what waits for an answer, and refuses it if the data is not the same any more. */
function openProposal(
  db: Database,
  person: DatasetPerson,
  found: FoundDataset,
  { conversationId, proposalId, items }: ConfirmFocusRequest,
): { conversation: Conversation; proposal: OpenProposal } {
  const conversation = findConversation(db, person, conversationId);
  const { proposal } = conversation;
  const isKnown =
    proposal?.items.length && items.every((id) => proposal.items.some((one) => one.id === id));
  if (
    conversation.datasetId !== found.row.id ||
    !proposal ||
    proposal.proposalId !== proposalId ||
    !isKnown
  ) {
    throw new HttpError("STALE_VERSION", "This is not waiting for an answer any more");
  }
  if (proposal.datasetVersion !== undefined && proposal.datasetVersion !== found.row.version) {
    throw new HttpError("STALE_VERSION", "The data has changed since this was suggested");
  }
  return { conversation, proposal };
}
const onlyChosen = (proposal: OpenProposal, chosen: readonly string[]): OpenProposal => ({
  ...proposal,
  items: proposal.items.filter(({ id }) => chosen.includes(id)),
});

/** Keeps or forgets what the person has left in a proposal. Each proposal counts once. */
export function settle(
  db: Database,
  person: DatasetPerson,
  found: FoundDataset,
  { action, items, said }: OpenProposal,
  isComplete?: boolean,
): void {
  const { id: datasetId } = found.row;
  const known = listFocus(db, person, datasetId);
  const { desk } = deskFor(db, found, known);
  transaction(db, () => {
    for (const { id, content, plan } of items) {
      if (action === "forget") {
        forgetFocus(db, person, id);
        continue;
      }
      if (!isUsable(content, desk.profile))
        throw new HttpError("STALE_VERSION", "The data has changed since this was suggested");
      keepFocus(
        db,
        person,
        datasetId,
        completed(desk, known, { content, plan }),
        said.slice(0, 500) || null,
      );
    }
    const isDated = items.some(({ content }) => content.kind === "goal" || content.kind === "flag");
    if (action === "remember" && isDated && isComplete !== undefined) {
      const now = listFocus(db, person, datasetId);
      const question = coverageQuestion(desk.withRules(now));
      if (question) {
        const content = coverageOf(question.to, isComplete);
        keepFocus(db, person, datasetId, completed(desk, now, { content }), null);
      }
    }
  });
}

export function confirmFocus(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  datasetId: string,
  request: ConfirmFocusRequest,
): FocusResponse {
  // Access is decided again. Somebody who has lost it keeps nothing about it either.
  const found = findDataset(db, person, datasetId);
  const { conversation, proposal } = openProposal(db, person, found, request);
  // First the conversation: of two requests at the same time, the second finds a later revision.
  saveConversation(db, person, { ...conversation, proposal: null });
  settle(db, person, found, onlyChosen(proposal, request.items), request.isComplete);
  return focusOf(db, briefings, person, datasetId);
}

/** The page as it would be. The proposal stays open, and nothing is stored. */
export function previewFocus(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  datasetId: string,
  request: ConfirmFocusRequest,
): FocusResponse {
  const found = findDataset(db, person, datasetId);
  const { proposal } = openProposal(db, person, found, request);
  briefings.countTry(person.userId);
  const known = listFocus(db, person, datasetId);
  const { desk } = deskFor(db, found, known);
  const chosen = onlyChosen(proposal, request.items);
  const question =
    request.isComplete === undefined
      ? null
      : coverageQuestion(desk.withRules(withProposed(desk, known, chosen, null)));
  const coverage =
    question && request.isComplete !== undefined
      ? completed(desk, known, { content: coverageOf(question.to, request.isComplete) })
      : null;
  const next = withProposed(desk, known, chosen, coverage);
  const page = makePage(desk.withRules(next), next);
  return toResponse(found, { profile: desk.profile, page }, next, true);
}

const notFound = () => new HttpError("NOT_FOUND", "Nothing like that is remembered");

export function changeByHand(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  id: string,
  request: ChangeFocusRequest,
): void {
  const before = listFocus(db, person).find((one) => one.id === id);
  if (!before) throw notFound();
  if (before.datasetId === null) {
    if (!("content" in request)) throw new HttpError("BAD_REQUEST", "This is not watched");
    changeFocus(db, person, id, request.version, { content: request.content });
    return;
  }
  const found = findDataset(db, person, before.datasetId);
  briefings.countTry(person.userId);
  const { desk } = deskFor(db, found, listFocus(db, person, before.datasetId));
  if ("content" in request) {
    const { content } = request;
    // A plan never comes from a browser, so what belongs to one can only be forgotten.
    if (
      ["first_view", "watch"].includes(content.kind) ||
      !isUsable({ ...content, ...unitless(content) }, desk.profile)
    )
      throw new HttpError("BAD_REQUEST", "There is no such column");
    const own = completed(desk, [], { content });
    // From here on another thing is watched, so the comparison begins anew, and the page says so.
    const watch = before.watch && { ...startWatch(desk.version, true), state: before.watch.state };
    changeFocus(db, person, id, request.version, { ...own, watch });
    return;
  }
  if (!canBeWatched(before.content)) throw new HttpError("BAD_REQUEST", "This is not watched");
  if (before.version !== request.version)
    throw new HttpError("STALE_VERSION", "It has been changed since");
  const problem = problemOf(before.content, desk.profile, before.basis);
  if ((request.watch === "on" || request.watch === "restart") && problem)
    throw new HttpError("BAD_REQUEST", "This cannot be used with this data any more");
  if (request.watch === "stop" && before.content.kind === "watch") {
    forgetFocus(db, person, id);
    return;
  }
  const watch =
    request.watch === "stop"
      ? undefined
      : request.watch === "restart"
        ? startWatch(desk.version, true)
        : { ...(before.watch ?? startWatch(desk.version)), state: request.watch };
  keepWatch(db, person, before, watch);
}
/** Confirming a rule again means it for the unit of now. */
const unitless = (content: FocusContent) =>
  content.kind === "goal" || content.kind === "flag" ? { unit: undefined } : {};

export function forgetByHand(db: Database, person: DatasetPerson, id: string): void {
  if (!forgetFocus(db, person, id)) throw notFound();
}

export function clearByHand(
  db: Database,
  person: DatasetPerson,
  { scope }: ClearFocusRequest,
): void {
  // Somebody may forget what they have said about data that is not open to them any more, so access is not asked for.
  clearFocus(db, person, scope === "everything" ? null : scope.datasetId);
}

/** The person has seen this version. Comparing with the one before goes on, and calling it new ends. */
export function seeFocus(
  db: Database,
  person: DatasetPerson,
  datasetId: string,
  version: number,
): void {
  const found = findDataset(db, person, datasetId);
  if (found.row.version !== version) return;
  transaction(db, () => {
    for (const item of listFocus(db, person, datasetId)) {
      if (item.watch?.state !== "on" || item.watch.checked >= version) continue;
      keepWatch(db, person, item, seenWatch(item.watch, version));
    }
  });
}

/** Only how the page is arranged. Null gives the order back to MySide. */
export function keepLayout(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  datasetId: string,
  view: FocusView | null,
): FocusResponse {
  const found = findDataset(db, person, datasetId);
  if (view === null) {
    const own = listFocus(db, person, datasetId).find(({ content }) => content.kind === "layout");
    if (own) forgetFocus(db, person, own.id);
  } else {
    const { page } = briefings.of(found);
    if (!page.layout.options.some((one) => one.view === view && one.isPossible))
      throw new HttpError("BAD_REQUEST", "This view is not possible with this data");
    transaction(db, () => {
      keepFocus(db, person, datasetId, { content: { kind: "layout", view } }, null);
    });
  }
  return focusOf(db, briefings, person, datasetId);
}

export function keepCoverage(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  datasetId: string,
  { version, through, isComplete }: CoverageFocusRequest,
): FocusResponse {
  const found = findDataset(db, person, datasetId);
  // What somebody has said about one file does not hold for another that came in between.
  if (found.row.version !== version)
    throw new HttpError("STALE_VERSION", "The data has changed since");
  const known = listFocus(db, person, datasetId);
  const { desk } = deskFor(db, found, known);
  const range = dateIn(desk.profile)?.range;
  if (!range || through < range.from)
    throw new HttpError("BAD_REQUEST", "There are no records up to that day");
  // Complete up to a day is a statement about the past records, so it cannot reach over more than the period of the last one.
  if (through > periodAround(range.to, "year").to)
    throw new HttpError("BAD_REQUEST", "There are no records up to that day");
  transaction(db, () => {
    const content = coverageOf(through, isComplete);
    keepFocus(db, person, datasetId, completed(desk, known, { content }), null);
  });
  return focusOf(db, briefings, person, datasetId);
}
