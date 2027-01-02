import { randomUUID } from "node:crypto";
import type {
  DatasetQueryResponse,
  Facts,
  FocusContent,
  FocusIntent,
  FocusMeasure,
  FocusView,
  GoalProgress,
  NextQuestion,
  Phrase,
} from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import { HttpError } from "../../middleware/errors.js";
import type { DatasetPerson } from "../dataset-api/analysis.js";
import { isolated, percent, plainName, WORDS } from "../dataset-api/answer-words.js";
import {
  saveConversation,
  type Conversation,
  type OpenProposal,
} from "../dataset-api/conversations.js";
import { withoutOpen } from "../dataset-api/query.service.js";
import { findDataset } from "../dataset-api/store.js";
import type { Plan } from "../datasets/plan.js";
import type { DatasetProfile } from "../datasets/profile.js";
import { countWords, labelOf, signed } from "./desk.js";
import { proposalOf, settle } from "./focus.service.js";
import {
  amountIn,
  describeFocus,
  fieldOf,
  isUsable,
  measuresIn,
  problemOf,
  VIEW_NAMES,
  wishesOf,
} from "./measures.js";
import { isAbout, notSetFor, scopeBehind, targetsIn, wholeOf } from "./beside.js";
import { asksOnlyForTarget, ASKS_TARGET } from "../datasets/parts.js";
import { insightId } from "./insights.js";
import { monthsNamed } from "../datasets/grounding.js";
import { deskFor, exploreFocus, type Briefings } from "./pages.js";
import { mayBePersonal, readStatement, startersFor, type Statement } from "./statement.js";
import { reasonOf, type Fitting, type Situation } from "./situations.js";
import { listFocus, type StoredFocus } from "./store.js";

/*
 * The part of a conversation that is about the person and their page. It proposes, asks and shows. Nothing is stored before the person has said yes,
 * and everything that it says about the data was calculated by the server.
 */

const YES =
  /^\s*(?:yes|yeah|yep|yup|sure|ok(?:ay)?|correct|right|exactly|do it|save (?:it|that)|keep (?:it|that)|remember (?:it|that)|please do|go ahead|أيوه|ايوه|ايوا|اه|نعم|تمام|ماشي)(?:[\s,]+(?:please|thanks|thank you|do it|remember (?:it|that)|من فضلك))*\s*[.!]*\s*$/iu;
const NO =
  /^\s*(?:no|nope|cancel|never mind|nevermind|don't|do not|not now|لأ|لا|خلاص)(?:[\s,]+(?:thanks|thank you|don't))*\s*[.!]*\s*$/iu;

export interface Asking {
  hasModel: boolean;
  /** The composition that the person sees, so that "this" can mean it. */
  view: FocusView | null;
  /** Runs a question that the last answer has offered. */
  follow: (request: { answerId: string; followUpId: string }) => DatasetQueryResponse;
}

/**
 * Answers a text about the person without a model. Null if it is a question about the data, or if the model should read it.
 */
export function answerPersonal(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  conversation: Conversation,
  text: string,
  asking: Asking,
): DatasetQueryResponse | null {
  const { proposal } = conversation;
  // Whoever has lost their access keeps nothing about this data either.
  const found = proposal ? findDataset(db, person, conversation.datasetId) : null;
  if (proposal && found && YES.test(text)) {
    if (proposal.datasetVersion !== undefined && proposal.datasetVersion !== found.row.version) {
      throw new HttpError("STALE_VERSION", "The data has changed since this was suggested");
    }
    const saved = saveConversation(db, person, withoutOpen(conversation));
    settle(db, person, found, proposal);
    const { page } = briefings.of(found);
    const isKept = proposal.action === "remember";
    return say(
      db,
      person,
      saved,
      "saved",
      [
        isKept
          ? {
              en: "Done. I'll remember that, here and in new conversations.",
              ar: "تمام. هفتكر ده هنا وفي أي محادثة جديدة.",
            }
          : { en: "Done. That is forgotten.", ar: "تمام. اتنسى." },
        ...(page.finding ? [page.finding.text] : page.briefing ? [page.briefing.headline] : []),
      ],
      [],
      isKept && page.layout.view ? { view: page.layout.view, whatIf: null } : undefined,
    );
  }
  if (proposal && NO.test(text)) {
    return say(db, person, withoutOpen(conversation), "nothing", [
      { en: "All right. Nothing has changed.", ar: "ماشي. مفيش حاجة اتغيرت." },
    ]);
  }
  const mayBe = mayBePersonal(text);
  // Arabic is not read by the rules for statements. What somebody has set for themselves is known here in every language.
  const mayAsk = ASKS_TARGET.test(text);
  if (!mayBe && !mayAsk) return null;
  const now = findDataset(db, person, conversation.datasetId);
  const { profile } = briefings.of(now);
  const contents = listFocus(db, person, conversation.datasetId).map(({ content }) => content);
  const hasAnswer = conversation.previousPlan !== null && conversation.previousPlan !== undefined;
  const known = { contents, hasAnswer, view: asking.view };
  const columns = profile.fields.map(({ name }) => name);
  const isOnlyTarget = mayAsk && asksOnlyForTarget(text, columns);
  const statement: Statement | null =
    (mayBe ? readStatement(text, profile, known, asking.hasModel) : null) ??
    (isOnlyTarget ? { kind: "show", what: "goal" } : null);
  return (
    statement && stateFocus(db, briefings, person, conversation, text, statement, "rules", asking)
  );
}

/** The person says where they are or what they are about to do, and asks for nothing. Their page follows what they have told about that. */
export function answerSituation(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  conversation: Conversation,
  fitting: Fitting,
): DatasetQueryResponse {
  const found = findDataset(db, person, conversation.datasetId);
  const calm = withoutOpen(conversation);
  if (fitting.kind === "several") {
    const { id: conversationId } = saveConversation(db, person, calm);
    return {
      ...{ conversationId, kind: "question" },
      question: fitting.items.some(({ content }) => /\p{Script=Arabic}/u.test(content.when))
        ? "قلتلي على موقفين ممكن يكونوا ده. أنهي واحد فيهم؟"
        : "You told me about two situations that could be this one. Which one is it?",
      // Each is the person's own sentence, so choosing one says it in the same words.
      choices: fitting.items.map(({ content }) => content.when),
    };
  }
  const { item } = fitting;
  const { page } = briefings.of(found, item);
  const view = page.layout.view ?? "records";
  const { when, then } = item.content;
  const wishes = wishesOf(then);
  return say(
    db,
    person,
    calm,
    "situation",
    [
      {
        en: `For “${isolated(when)}” you told me: ${WORDS.en.list(wishes.map(({ en }) => en))}. That is how your page looks now.`,
        ar: `لـ «${isolated(when)}» قلتلي: ${WORDS.ar.list(wishes.map(({ ar }) => ar))}. صفحتك بقت كده دلوقتي.`,
      },
      ...(page.finding ? [page.finding.text] : page.briefing ? [page.briefing.headline] : []),
    ],
    page.briefing?.actions,
    { view, whatIf: null, situation: item.id },
  );
}

/** What becomes of a statement, whoever has understood it. */
export function stateFocus(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  conversation: Conversation,
  text: string,
  statement: Statement,
  by: NonNullable<OpenProposal["by"]>,
  asking?: Pick<Asking, "follow">,
): DatasetQueryResponse {
  const found = findDataset(db, person, conversation.datasetId);
  const { profile, page } = briefings.of(found);
  const { briefing, layout, finding } = page;
  const known = listFocus(db, person, conversation.datasetId);
  const calm = withoutOpen(conversation);
  const isShort = known.some(
    ({ content }) => content.kind === "answers" && content.length === "short",
  );
  switch (statement.kind) {
    case "show":
      return withLeft(show(statement.what), statement.left);
    case "view":
      return withLeft(view(statement.view, statement.whatIf), statement.left);
    case "ask": {
      const saved = saveConversation(db, person, calm);
      const { id: conversationId } = saved;
      const question = `Which column do you mean by “${isolated(statement.word)}”?`;
      return {
        conversationId,
        kind: "question",
        question,
        choices: statement.choices.map((one) => one.text),
      };
    }
    case "pin": {
      const plan = conversation.previousPlan as Plan;
      const content: FocusContent = { kind: "first_view", title: titleOf(plan, profile) };
      return propose("remember", [{ id: randomUUID(), content, plan }], [], statement.left);
    }
    case "watch": {
      const plan = conversation.previousPlan as Plan;
      const content: FocusContent = { kind: "watch", title: titleOf(plan, profile) };
      return propose("remember", [{ id: randomUUID(), content, plan }], []);
    }
    case "layout": {
      const option = layout.options.find((one) => one.view === statement.view);
      if (!option?.isPossible) {
        return say(db, person, calm, "nothing", [
          option?.reason ?? { en: "That view is not possible here.", ar: "العرض ده مش ممكن هنا." },
        ]);
      }
      const content: FocusContent = { kind: "layout", view: statement.view };
      return propose("remember", [{ id: randomUUID(), content }], []);
    }
    case "forget": {
      const isMeant = ({ content }: StoredFocus) =>
        statement.what.includes("all") || statement.what.includes(content.kind);
      const items = known.filter(isMeant).map(({ id, content }) => ({ id, content }));
      return items.length > 0
        ? propose("forget", items, [], statement.left)
        : say(db, person, calm, "nothing", [
            {
              en: "I don't remember anything like that, so there is nothing to forget.",
              ar: "مش فاكر حاجة زي كده، فمفيش حاجة تتنسى.",
            },
            ...notKept(statement.left),
          ]);
    }
    case "remember": {
      const items = statement.contents
        .filter((content) => isUsable(content, profile))
        .map((content) => ({ id: randomUUID(), content }));
      const refused = statement.contents.flatMap((content) => {
        const problem = problemOf(content, profile);
        return problem ? [whyNot(content, problem)] : [];
      });
      const notes = [...statement.notes, ...refused];
      // What is known already needs no second yes.
      const isNew = items.filter(
        ({ content }) => !known.some((one) => isSameRule(one.content, content)),
      );
      if (isNew.length === 0) {
        const lines =
          items.length > 0
            ? [
                {
                  en: "I know that already, and it is in use.",
                  ar: "عارف ده من قبل، ومستخدم فعلًا.",
                },
              ]
            : refused.length > 0
              ? []
              : [
                  {
                    en: "There is no column here that this could be about.",
                    ar: "مفيش عمود هنا ممكن يبقى عن ده.",
                  },
                ];
        return say(db, person, calm, "nothing", [...lines, ...notes, ...notKept(statement.left)]);
      }
      return propose("remember", isNew, notes, statement.left);
    }
  }

  /** The next question goes on from what this answer is about. */
  function about(facts: Pick<Facts, "period" | "dateField">, measure: FocusMeasure): Conversation {
    const scope = scopeBehind(profile, facts, measure);
    return scope ? { ...calm, scope, isLost: false } : calm;
  }

  function propose(
    action: OpenProposal["action"],
    items: OpenProposal["items"],
    notes: Phrase[],
    left?: readonly string[],
  ): DatasetQueryResponse {
    const { desk } = deskFor(db, found, known);
    const proposal: OpenProposal = {
      ...{ proposalId: randomUUID(), action, items, said: text, by },
      datasetVersion: desk.version,
    };
    const shown = proposalOf(desk, known, proposal, notes, left);
    const { id: conversationId } = saveConversation(db, person, { ...calm, proposal });
    return { conversationId, kind: "focus_proposal", proposal: shown };
  }

  /** Another composition, with what it says in one line. Nothing is remembered, and no model is asked. */
  function view(wanted: FocusView, whatIf: string | null): DatasetQueryResponse {
    if (wanted === "records" && asking) {
      // "The records behind that" are those of the last answer, if there is one.
      const last = conversation.answers.at(-1);
      const next = last?.followUps?.find(
        ({ plan }) => (plan as { kind?: unknown }).kind === "records",
      );
      const isLast =
        last && JSON.stringify(last.plan) === JSON.stringify(conversation.previousPlan);
      if (isLast && next) return asking.follow({ answerId: last.id, followUpId: next.id });
    }
    const option = layout.options.find((one) => one.view === wanted);
    if (!option?.isPossible) {
      return say(db, person, calm, "nothing", [
        option?.reason ?? { en: "That view is not possible here.", ar: "العرض ده مش ممكن هنا." },
      ]);
    }
    const { compare: compared, goal } = page;
    const own =
      wanted === "compare" && compared
        ? about(compared.facts, compared.measure)
        : wanted === "goal" && goal
          ? aboutGoal(goal.progress)
          : calm;
    return say(db, person, own, "view", linesFor(wanted, whatIf), [], { view: wanted, whatIf });
  }

  function aboutGoal({ itemId, facts }: GoalProgress): Conversation {
    const content = known.find(({ id }) => id === itemId)?.content;
    return content?.kind === "goal" ? about(wholeOf(facts, content), content.measure) : calm;
  }

  function linesFor(wanted: FocusView, whatIf: string | null): Phrase[] {
    const { compare, goal, exceptions, timeline } = page;
    const name = VIEW_NAMES[wanted];
    switch (wanted) {
      case "compare": {
        if (!compare) return [name];
        const field = fieldOf(profile, compare.by);
        const { total, facts } = compare;
        const against = facts.comparedName ?? { en: "", ar: "" };
        const size = amountIn(total.change.value ?? "0", total.change.unit);
        const moved = compare.rows.slice(0, 3).flatMap(({ label, change }) => {
          if (!field || change.value === null || change.value === "0") return [];
          const own = amountIn(change.value, change.unit);
          const line = labelOf(field, label);
          return [{ en: `${line.en} ${signed(own.en)}`, ar: `${line.ar} ${signed(own.ar)}` }];
        });
        return [
          {
            en: `${compare.title.en} in ${facts.periodName.en}: ${signed(size.en)} against ${against.en}.`,
            ar: `${compare.title.ar} في ${facts.periodName.ar}: ${signed(size.ar)} مقابل ${against.ar}.`,
          },
          ...(moved.length > 0
            ? [
                {
                  en: `${moved.map(({ en }) => en).join(", ")}.`,
                  ar: `${moved.map(({ ar }) => ar).join("، ")}.`,
                },
              ]
            : []),
        ];
      }
      case "goal": {
        if (!goal) return [name];
        if (whatIf === null)
          return [
            {
              en: "Try another target here. Nothing is saved until you say so.",
              ar: "جرّب هدف تاني هنا. مفيش حاجة بتتحفظ غير لما تقول.",
            },
          ];
        const tried = exploreFocus(db, briefings, found, {
          ...{ view: "goal", itemId: goal.progress.itemId, target: whatIf },
        });
        if (tried.view !== "goal") return [name];
        const { progress } = tried.goal;
        const target = amountIn(whatIf, progress.target.unit);
        const actual = amountIn(progress.actual.value ?? "0", progress.actual.unit);
        const share = percent(progress.reached.value ?? "0");
        return [
          {
            en: `With a target of ${target.en}, ${progress.facts.periodName.en} would be at ${share}. ${progress.text.en}`,
            ar: `لو الهدف ${target.ar}، ${progress.facts.periodName.ar} هيبقى ${share}. ${progress.text.ar}`,
          },
          {
            en: `The result stays ${actual.en}. This is only a try, and your saved target is the same.`,
            ar: `النتيجة زي ما هي: ${actual.ar}. دي تجربة بس، وهدفك المحفوظ ماتغيرش.`,
          },
        ];
      }
      case "exceptions": {
        if (!exceptions) return [name];
        if (whatIf === null || exceptions.itemId === null)
          return [{ en: exceptions.text.en, ar: exceptions.text.ar }];
        const tried = exploreFocus(db, briefings, found, {
          ...{ view: "exceptions", itemId: exceptions.itemId, value: whatIf },
        });
        if (tried.view !== "exceptions") return [name];
        const { title, text: said } = tried.exceptions;
        return [
          { en: `${title.en}: ${said.en}`, ar: `${title.ar}: ${said.ar}` },
          {
            en: "This is only a try, and your saved rule is the same.",
            ar: "دي تجربة بس، وقاعدتك المحفوظة ماتغيرتش.",
          },
        ];
      }
      case "timeline": {
        const count = timeline?.points.filter(({ figure }) => figure === null).length ?? 0;
        return [
          timeline
            ? {
                en: `${timeline.title.en} over ${timeline.points.length} periods${count > 0 ? `, ${count} of them without records` : ""}.`,
                ar: `${timeline.title.ar} على ${timeline.points.length} فترات${count > 0 ? `، منهم ${count} من غير سجلات` : ""}.`,
              }
            : name,
        ];
      }
      case "records":
        return [
          {
            en: "Here are the records themselves. You can sort them and open each one.",
            ar: "دي السجلات نفسها. ممكن ترتبها وتفتح أي واحد.",
          },
        ];
      case "briefing":
        return [briefing?.headline ?? name];
    }
  }

  function show(what: "goal" | "attention" | "memory"): DatasetQueryResponse {
    if (what === "memory") {
      const lines = known.map(({ content }) => describeFocus(content, profile));
      return say(db, person, calm, "memory", lines.length > 0 ? lines : [NOTHING_KNOWN(profile)]);
    }
    if (what === "goal") {
      const months = monthsNamed(text);
      const asked = targetsIn(deskFor(db, found, known).desk, text);
      const goals = (
        asked && asked.found.length > 0 ? asked.found : (briefing?.goals ?? [])
      ).toSorted(
        (one, other) => Number(isAbout(other.facts, months)) - Number(isAbout(one.facts, months)),
      );
      const [main] = goals;
      const item = known.find(({ id }) => id === main?.itemId)?.content;
      const lines = goals.map(({ title, reached, actual, target, text: said, facts }) => {
        const [a, t] = [figureText(actual), figureText(target)];
        const share = percent(reached.value ?? "0");
        return {
          en: `${title.en}: ${a.en} of ${t.en} in ${facts.periodName.en}, ${share}. ${said.en}`,
          ar: `${title.ar}: ${a.ar} من ${t.ar} في ${facts.periodName.ar}، ${share}. ${said.ar}`,
        };
      });
      const [first] = measuresIn(profile);
      const example = first?.field ? nameOfField(profile, first.field) : "records";
      return say(
        db,
        person,
        main && item?.kind === "goal" ? about(wholeOf(main.facts, item), item.measure) : calm,
        "goal",
        lines.length > 0
          ? [...(asked && asked.found.length === 0 ? [notSetFor(asked.period)] : []), ...lines]
          : [
              {
                en: `You have not told me a target yet. You could say: “My monthly ${example} target is …”, with your number.`,
                ar: `لسه ما قلتليش هدف. ممكن تقول: «My monthly ${example} target is …» ومعاها رقمك.`,
              },
            ],
        briefing?.actions,
        page.goal ? { view: "goal", whatIf: null } : undefined,
      );
    }
    if (!finding || !briefing) return say(db, person, calm, "attention", [NOTHING_KNOWN(profile)]);
    const facts =
      briefing.goals.find(({ itemId }) => itemId === finding.itemId)?.facts ??
      briefing.flags.find(({ itemId }) => itemId === finding.itemId)?.facts ??
      briefing.facts;
    const used = countWords(facts.records.used);
    const source = isolated(found.summary.title);
    const { insight } = briefing;
    const others = briefing.observations
      .filter(({ kind }) => kind !== "fact")
      .map((one) => one.text);
    const next = [insight, ...briefing.observations].flatMap((one) => one?.next ?? []);
    const { content: meant } = known.find(({ id }) => id === finding.itemId) ?? {};
    const measure: FocusMeasure | undefined =
      meant?.kind === "goal"
        ? meant.measure
        : meant?.kind === "flag"
          ? { op: "count", field: null }
          : measuresIn(profile)[0];
    return say(
      db,
      person,
      measure ? about(facts, measure) : calm,
      "attention",
      [
        // First what the page does not say by itself, and why it is worth a look. What the page begins with comes after it.
        ...(insight ? [insight.text, insight.reason] : []),
        finding.text,
        ...(finding.detail ? [finding.detail] : []),
        {
          en: `${finding.because.en}. Calculated as ${facts.calculation.en}, from ${used.en} in ${source}, version ${facts.version}.`,
          ar: `${finding.because.ar}. محسوبة كده: ${facts.calculation.ar}، من ${used.ar} في ${source}، نسخة ${facts.version}.`,
        },
        ...(isShort ? [] : others.slice(0, 2)),
      ],
      [...next, ...briefing.actions],
      { view: insight?.view === "exceptions" ? "exceptions" : finding.view, whatIf: null },
    );
  }
}

const isSameRule = (one: FocusContent, other: FocusContent) => {
  const plain = (content: FocusContent) =>
    JSON.stringify(
      Object.entries({ ...content, unit: undefined })
        .filter(([, value]) => value !== undefined)
        .toSorted(([first], [second]) => (first < second ? -1 : 1)),
    );
  return plain(one) === plain(other);
};

/** Their own words that nothing was made of. Whoever reads only what was understood would take them for done. */
const notKept = (left: readonly string[] = []): Phrase[] =>
  left.map((said) => ({
    en: `I left this out: “${isolated(said)}”. Say it on its own, or in other words.`,
    ar: `سبت ده: «${isolated(said)}». قوله لوحده أو بكلمات تانية.`,
  }));

/** The answer to the first of several wishes says which ones wait. */
const withLeft = (
  response: DatasetQueryResponse,
  left: readonly string[] | undefined,
): DatasetQueryResponse =>
  response.kind === "focus"
    ? { ...response, lines: [...response.lines, ...notKept(left)] }
    : response;

const nameOfField = (profile: DatasetProfile, name: string) => {
  const field = fieldOf(profile, name);
  return isolated(field ? plainName(field) : name);
};
const figureText = ({ value, unit }: { value: string | null; unit: string | null }): Phrase =>
  amountIn(value ?? "0", unit);

/** Why something that was understood cannot be used with this table. */
function whyNot(content: FocusContent, problem: NonNullable<ReturnType<typeof problemOf>>): Phrase {
  const field =
    content.kind === "goal" ? content.measure.field : "field" in content ? content.field : null;
  const name = isolated(field ?? "");
  switch (problem) {
    case "unit_changed":
      return {
        en: `${name} has amounts in several currencies, which are never added together. A target needs one.`,
        ar: `${name} فيه أكتر من عملة، ومابيتجمعوش مع بعض. الهدف محتاج عملة واحدة.`,
      };
    case "totals_only":
      return {
        en: `You only get totals of ${name} here, without periods or single records.`,
        ar: `متاحلك إجماليات ${name} بس هنا، من غير فترات أو سجلات.`,
      };
    case "no_date":
      return {
        en: "No column says when something happened, so nothing can be followed by month.",
        ar: "مفيش عمود بيقول امتى، فمش ممكن نتابع كل شهر.",
      };
    default:
      return {
        en: field === null ? "This cannot be used here." : `${name} cannot be used for this.`,
        ar: field === null ? "ده مش ممكن هنا." : `${name} مش ممكن يستخدم في ده.`,
      };
  }
}

const NOTHING_KNOWN = (profile: DatasetProfile): Phrase => {
  const [starter = "I care about …"] = startersFor(profile);
  return {
    en: `I don't know yet what matters to you here. Tell me, for example: “${starter}”`,
    ar: `لسه مش عارف إيه اللي يهمك هنا. قولي مثلًا: «${starter}»`,
  };
};

function say(
  db: Database,
  person: DatasetPerson,
  conversation: Conversation,
  about: Extract<DatasetQueryResponse, { kind: "focus" }>["about"],
  lines: Phrase[],
  next: readonly NextQuestion[] = [],
  intent?: FocusIntent,
): DatasetQueryResponse {
  const { id: conversationId } = saveConversation(db, person, conversation);
  // What has been answered here already is no next question.
  const answered = new Set(conversation.answers.map(({ plan }) => insightId(plan)));
  const own = next.filter(
    ({ id }, index) => !answered.has(id) && next.findIndex((one) => one.id === id) === index,
  );
  return {
    ...{ conversationId, kind: "focus", about, lines, next: own.slice(0, 3) },
    ...(intent && { intent }),
  };
}

/** An answer as this person likes it: shorter, or with their kind of picture first. Nothing in it is calculated again. */
export function asTheyLike(
  response: DatasetQueryResponse,
  contents: readonly FocusContent[],
  /** The situation that they have spoken of in the same breath. */
  now: Situation | null = null,
): DatasetQueryResponse {
  if (response.kind !== "answer") return response;
  const isShort = contents.some((one) => one.kind === "answers" && one.length === "short");
  const look = contents.find((one) => one.kind === "look");
  const prefer = look?.kind === "look" ? look.prefer : null;
  const isLiked = (display: string) =>
    prefer === "tables"
      ? display === "table"
      : prefer === "charts" && ["bar", "line"].includes(display);
  const [first, ...others] = response.told;
  return {
    ...response,
    ...(now && { situation: { id: now.id, text: reasonOf(now) } }),
    displays: [...response.displays].sort(
      (one, other) => Number(isLiked(other)) - Number(isLiked(one)),
    ),
    // What went wrong, how the question was understood and what is missing are never left out.
    told:
      isShort && first
        ? [
            first,
            ...others.filter(({ kind }) =>
              ["exception", "target", "understood", "note"].includes(kind),
            ),
          ]
        : response.told,
  };
}

/** What an answer is about, for a page that begins with it. */
export function titleOf(plan: Plan, profile: DatasetProfile): string {
  const own = (name: string) => plainNameOf(profile, name);
  const when = plan.where.flatMap((filter) =>
    filter.op === "between" &&
    profile.fields.some(({ name, type }) => name === filter.field && type === "date")
      ? [`, ${WORDS.en.period({ from: String(filter.from), to: String(filter.to) })}`]
      : [],
  );
  if (plan.kind === "records") {
    const [sort] = plan.sort;
    return `${sort ? `Records by ${own(sort.field)}` : "Records"}${when[0] ?? ""}`.slice(0, 120);
  }
  const what = plan.measures
    .slice(0, 2)
    .map((measure) => WORDS.en.what(measure, own, false))
    .join(" and ");
  const by = plan.groupBy.map(({ field, bucket }) => bucket ?? own(field)).join(" and ");
  const title = `${what}${by ? ` by ${by}` : ""}${when[0] ?? ""}`;
  return (title.charAt(0).toUpperCase() + title.slice(1)).slice(0, 120);
}
const plainNameOf = (profile: DatasetProfile, name: string) => {
  const field = fieldOf(profile, name);
  return field ? plainName(field) : name;
};
