import {
  FocusViewSchema,
  type FocusContent,
  type FocusMeasure,
  type FocusPeriod,
  type GoalPeriod,
  type Phrase,
} from "@myside/contracts";
import { z } from "zod";
import { isolated, plainName } from "../dataset-api/answer-words.js";
import { toDecimal, toText } from "../datasets/decimal.js";
import { wholePeriod } from "../datasets/calendar.js";
import { isWordFor, placeOf, spoken } from "../datasets/grounding.js";
import type { DatasetProfile, FieldProfile } from "../datasets/profile.js";
import { flat, monthOf, wordsIn } from "../datasets/readings.js";
import { numbersIn } from "../datasets/said.js";
import {
  breakdownsIn,
  COUNT,
  dateIn,
  fieldOf,
  flagsIn,
  isSame,
  measureOf,
  unitOf,
} from "./measures.js";
import {
  amountsSaid,
  clausesOf,
  comparedWith,
  isDenied,
  isForgetting,
  MOST_MEASURES,
  onePerKind,
  otherCurrency,
  passedOver,
  readThoughts,
  replacedIn,
  THEM,
  tooMany,
  withTheLatest,
  type ForgetWhat,
  type Known,
  type Statement,
} from "./statement.js";
import { mainPeriod, withoutPeriods } from "./words.js";

/*
 * What a model may say about the person who speaks, and what it is told about them. It only understands. It goes through their words piece by piece and
 * says for each what it is, with the words themselves. So the code can look whether they were said, and whether any were left out: every column is
 * looked up, every amount has to be in the words, and nothing is kept before they have confirmed it.
 */

const MEANS = {
  matters: '"field" is important to them',
  matters_less: '"field" is less important to them than another',
  target: 'an amount to reach every month, quarter or year: "field", "amount", "every", "period"',
  limit: "an amount that a whole month, quarter or year has to stay below, with the same",
  watch_records:
    'single records that they want to follow, track or have flagged, such as everything over an amount, also if they call it a limit for each one: "field", "op", "amount", "by", "period"',
  divide_by: 'they look at things by "field"',
  charts: "they like charts",
  tables: "they like tables or exact figures",
  short_answers: "they like short answers",
  full_answers: "they like detailed answers",
  calls_field: 'their own word for "field", in "name"',
  complete: 'all records of "period" are there',
  not_complete: 'records of "period" are still missing',
  forget: 'something of this that they no longer want, in "forget"',
  first_view: "the answer that they see should come first from now on",
  open_view: 'a way to see the page now, in "view"',
  try_amount: 'another target or limit that they only want to try, in "amount"',
  ask_target: "they ask how far their target is",
  ask_attention: "they ask what to look at",
  ask_memory: "they ask what you know about them",
  question: "something that they want to know from the data once, now",
  nothing: "nothing to remember, such as who they are, what they do for a living, or a greeting",
} as const;
type Means = keyof typeof MEANS;

export function rememberInput() {
  const field = z.string().max(100);
  return z.strictObject({
    parts: z
      .array(
        z.strictObject({
          said: z
            .string()
            .max(500)
            .describe(
              "Their exact words for this one thing, copied. Two things in one sentence are two parts.",
            ),
          is: z.enum(Object.keys(MEANS) as [Means, ...Means[]]).describe(
            Object.entries(MEANS)
              .map(([name, means]) => `"${name}": ${means}`)
              .join(". "),
          ),
          field: field
            .optional()
            .describe(
              'Always for "matters", "matters_less", "target", "limit", "watch_records", "divide_by" and "calls_field": the one of "fields" that they mean, also if they call it something else. "records" for how many records there are.',
            ),
          amount: z.string().max(40).optional().describe("The number that they said, in digits."),
          op: z.enum(["more_than", "at_least", "less_than", "at_most"]).optional(),
          by: field
            .optional()
            .describe('For "watch_records": the field that they want to count them by.'),
          every: z.enum(["month", "quarter", "year"]).optional(),
          period: z
            .string()
            .max(20)
            .optional()
            .describe(
              'Only if they name one: "2026-09", "2026-Q3", "2026", or "latest_complete" for the latest complete one.',
            ),
          name: z.string().max(60).optional().describe('For "calls_field": their word.'),
          forget: z
            .enum([
              ...["goal", "flag", "metrics", "breakdown", "meaning", "look", "answers"],
              ...["first_view", "layout", "watch", "all"],
            ] as const)
            .optional(),
          view: FocusViewSchema.optional(),
        }),
      )
      .describe(
        "Go through everything that they say now, from the first word to the last. One part for each thing, in their order, and nothing left out.",
      ),
  });
}
export type RememberInput = z.infer<ReturnType<typeof rememberInput>>;
export type Part = RememberInput["parts"][number];

export interface Understood {
  /** With everything that the person has to be told was left out. */
  statement: Statement | null;
  /** Their words that are in no part, or in one that cannot be used. A model can look at them once more. */
  left: string[];
}

/**
 * Makes a statement of what a model has said, possibly in several answers. What the rules have read themselves stays as they have read it. A part whose
 * words nobody has said does not count, and one that cannot be used is told in the person's own words.
 */
export function statementOf(
  parts: readonly Part[],
  profile: DatasetProfile,
  text: string,
  known: Known,
): Understood {
  const own = readThoughts(text, profile, known);
  const thoughts = clausesOf(text);
  const isOwn = (clause: string) => own?.read.includes(clause) ?? false;
  const wanted = thoughts.filter((clause) => !isOwn(clause));
  const all = tokens(text);

  /** Only what was said, and not by the rules' own reading already. */
  const quoted = parts.flatMap((part) => {
    const place = placeOf(tokens(part.said), all);
    if (part.said.trim() === "" || place === -1) return [];
    // It can quote a piece of a thought, or more than one, such as with the "please" before it.
    const about = thoughts.filter((one) => holds(one, part.said) || holds(part.said, one));
    if (about.length > 0 && about.every(isOwn)) return [];
    const clause = about.find((one) => !isOwn(one)) ?? null;
    // What lies above an amount is single records. A month has no "more than" to stay below.
    const isRule = part.is === "limit" && (part.op === "more_than" || part.op === "at_least");
    const is = isRule ? "watch_records" : part.is;
    return [{ ...part, is, clause, field: part.field ?? columnIn({ ...part, is }) }];
  });
  const heard = joined(quoted);
  const notes: Phrase[] = [...(own?.notes ?? [])];
  const contents: FocusContent[] = [...(own?.contents ?? [])];
  const used: string[] = [];
  const left: string[] = [];
  /** Understood, and about something else, such as a question about the data. */
  const aside: string[] = [];
  const commands: { statement: Statement; said: string }[] = [];
  const forgets: { what: ForgetWhat; said: string }[] = [];
  const less: FocusMeasure[] = [];
  const more: FocusMeasure[] = [];
  /** The words that a part of the statement was made of. */
  const saidFor = new Map<FocusContent, string>();

  const unusable: typeof heard = [];
  const idle = heard.filter(({ is }) => is === "nothing");
  for (const part of heard) {
    if (part.is === "nothing") continue;
    if (take(part)) used.push(part.said, ...part.also);
    else unusable.push(part);
  }
  // Said better in another part, it is not missing any more. Whatever else its words name is looked for below.
  for (const { said, is } of unusable) {
    const isRepaired = heard.some(
      (other) =>
        used.includes(other.said) &&
        ((other.is === is && holds(other.said, said)) ||
          // Or in several parts, one for each thing.
          (other.is.startsWith(is) && holds(said, other.said))),
    );
    // Of "profit matters more than sales", the sales.
    if (!isRepaired) left.push((is === "matters_less" && comparedWith(said)) || said);
  }
  const measures = [...more, ...less].filter(
    (one, index, every) => every.findIndex((other) => isSame(one, other)) === index,
  );
  if (measures.length > 0) {
    const before = contents.find((one) => one.kind === "metrics");
    const all_ = [...(before?.measures ?? []), ...measures].filter(
      (one, index, every) => every.findIndex((other) => isSame(one, other)) === index,
    );
    if (before) contents.splice(contents.indexOf(before), 1);
    contents.unshift({ kind: "metrics", measures: all_.slice(0, MOST_MEASURES) });
    notes.push(...tooMany(all_, profile));
  }
  divideRules();
  accountForColumns();
  for (const { clause, field } of own?.habits ?? []) {
    if (contents.length === 0) break;
    used.push(clause);
    // Whatever the model took it for, it is in the statement now.
    for (const list of [left, aside]) {
      for (const said of [...list]) if (holds(clause, said)) list.splice(list.indexOf(said), 1);
    }
    const rules = contents.filter((one) => one.kind === "flag" && one.by === null);
    const [rule] = rules;
    if (rule?.kind === "flag" && rules.length === 1 && THEM.test(clause))
      change(contents.indexOf(rule), { ...rule, by: field });
    else if (!contents.some(({ kind }) => kind === "breakdown"))
      contents.push({ kind: "breakdown", field });
  }

  // Who somebody is says nothing to remember. A number, a way to see things, or a column that is nowhere else, says something.
  for (const { said } of idle) (lostIn(said).length === 0 ? used : left).push(said);
  // Every thought has to be somewhere, and whatever it names, also if the model has quoted all of it for one thing only.
  const elsewhere = [
    ...aside,
    ...commands.map(({ said }) => said),
    ...forgets.map(({ said }) => said),
  ];
  const isTold = (words: string) => [...left, ...elsewhere].some((said) => names(said, words));
  for (const clause of wanted) {
    const isHeard = [...used, ...left].some((said) => holds(said, clause) || holds(clause, said));
    if (!isHeard) {
      if (wordsIn(flat(clause)).length > 1) left.push(clause);
      continue;
    }
    if (isTold(clause)) continue;
    const lost = lostIn(cutOut(clause, likings())).filter((words) => !isTold(words));
    left.push(...lost.map((words) => phraseOf(words, clause, lost)));
  }
  // "Profit matters more than sales" says something about both, also in a language in which no column is named.
  for (const { is, said } of heard) {
    const other = is === "matters" && used.includes(said) ? comparedWith(said) : null;
    const isThere =
      measures.length > 1 ||
      measures.some(({ field }) => other !== null && field !== null && names(other, field));
    if (other !== null && !isThere && !isTold(other)) left.push(other);
  }
  const told = [...new Set(left.map((said) => said.trim().replace(JOINING, "")))];
  // Of the same words, once shorter and once longer, the longer ones.
  const missing = told.filter((one) => !told.some((other) => other !== one && holds(other, one)));
  const besides = (others: readonly string[]) => {
    const rest = [...new Set([...missing, ...aside, ...others])].filter((one) => one !== "");
    return rest.length > 0 ? { left: rest } : {};
  };

  if (forgets.length > 0) {
    // One thing after another: what they want to add waits until this is settled.
    const isLeft = (said: string) => !forgets.some((one) => one.said === said);
    const others = contents.length > 0 ? [...(own?.read ?? []), ...used].filter(isLeft) : [];
    return {
      statement: {
        ...{ kind: "forget", what: [...new Set(forgets.map(({ what }) => what))] },
        ...besides(others),
      },
      left: missing,
    };
  }
  if (contents.length > 0) {
    // The same words, read once more in a second answer, are no second wish.
    const isReadAgain = (one: FocusContent, index: number) => {
      const said = saidFor.get(one);
      return contents.slice(index + 1).some((later) => {
        const again = saidFor.get(later);
        if (said === undefined || again === undefined || one.kind !== later.kind) return false;
        return holds(said, again) || holds(again, said);
      });
    };
    const settled = contents.filter((one, index) => !isReadAgain(one, index));
    return {
      statement: {
        ...{ kind: "remember", contents: onePerKind(settled) },
        notes: [...notes, ...replacedIn(settled, profile)],
        ...besides(commands.map(({ said }) => said)),
      },
      left: missing,
    };
  }
  const [command, ...others] = commands;
  const statement = command && { ...command.statement, ...besides(others.map(({ said }) => said)) };
  return { statement: statement ?? null, left: missing };

  /** False if it says something that cannot be used. Then the person is told. */
  function take(part: Heard): boolean {
    const { is, also } = part;
    const said = [part.said, ...also].join(". ");
    const found = part.field === undefined ? undefined : fieldOf(profile, part.field);
    // The period in these words comes before one from elsewhere in the text, and one that the model has left out is still theirs.
    const period = periodOf(part.period, said) ?? periodIn(said) ?? periodOf(part.period, text);
    switch (is) {
      case "nothing":
        return true;
      case "question":
        aside.push(said);
        return true;
      case "matters":
      case "matters_less": {
        // "I care about branches" says by what they look at things.
        const place = breakdownsIn(profile).find(({ name }) => name === part.field);
        if (is === "matters" && place && measureOf(place) === null)
          return take({ ...part, is: "divide_by" });
        const measure = measured(part.field, said);
        if (!measure) return false;
        // A target says an amount, and not that this matters more than anything else.
        const isSaidTwice = heard.some(
          (other) =>
            ["target", "limit", "watch_records"].includes(other.is) &&
            amountOf(other.amount, other.said) !== null &&
            holds(other.said, said),
        );
        if (isSaidTwice) return true;
        (is === "matters" ? more : less).push(measure);
        return true;
      }
      case "target":
      case "limit": {
        const target = amountOf(part.amount, said);
        // "My target is 300" names no column. Then the model's is told, and one that the words speak against is not taken.
        if (found && !isNamedIn(all, found.name)) {
          if (!standsFor(said, found)) return false;
          explain(said, found);
        }
        const measure =
          part.field === undefined
            ? (more[0] ??
              contents.flatMap((one) => (one.kind === "metrics" ? one.measures : []))[0])
            : measured(part.field, null);
        if (target === null || target === "0" || !measure || !dateIn(profile)) return false;
        const every = part.every ?? period?.every ?? "month";
        const isWhole = period && (period.period.kind !== "fixed" || period.every === every);
        if (period && !isWhole) notes.push(withTheLatest(every));
        warnOfCurrency(said, unitOf(profile, measure));
        return add(
          {
            ...{ kind: "goal", measure, target, every, isLimit: is === "limit" },
            ...(isWhole && { period: period.period }),
          },
          said,
        );
      }
      case "watch_records": {
        const value = amountOf(part.amount, said);
        const field = flagsIn(profile).find(({ name }) => name === part.field);
        if (value === null || !field || !part.op) return false;
        if (!isNamedIn(all, field.name)) {
          if (!standsFor(said, field)) return false;
          explain(said, field);
        }
        const by = breakdownsIn(profile).find(({ name }) => name === part.by)?.name ?? null;
        warnOfCurrency(said, unitOf(profile, { op: "sum", field: field.name }));
        return add(
          {
            ...{ kind: "flag", field: field.name, op: part.op, value, by },
            every: period?.every ?? "month",
            period: period?.period ?? { kind: "latest" },
          },
          said,
        );
      }
      case "divide_by": {
        const field = breakdownsIn(profile).find(({ name }) => name === part.field);
        if (!field || !standsFor(said, field)) return false;
        explain(said, field);
        return add({ kind: "breakdown", field: field.name }, said);
      }
      case "charts":
      case "tables": {
        const other = is === "charts" ? "tables" : "charts";
        return add({ kind: "look", prefer: isDenied(is, part.said, text) ? other : is }, said);
      }
      case "short_answers":
        return add({ kind: "answers", length: "short" }, said);
      case "full_answers":
        return add({ kind: "answers", length: "full" }, said);
      case "calls_field": {
        const means = part.name?.trim() ?? "";
        // Their own words, and none that a model has thought of.
        const isTheirs = means !== "" && tokens(means).every((word) => all.includes(word));
        if (!found || !isTheirs) return false;
        return add({ kind: "meaning", field: found.name, means }, said);
      }
      case "complete":
      case "not_complete": {
        if (period?.period.kind !== "fixed" || !SAYS_COMPLETE.test(said)) return false;
        const { to } = period.period;
        return add(
          {
            kind: "coverage",
            ...(is === "complete" ? { through: to, open: null } : { through: null, open: to }),
          },
          said,
        );
      }
      case "forget":
        // What is meant can be unclear. It is never everything, unless they say so.
        if (!part.forget || !isForgetting(said)) return false;
        if (part.forget === "all" && !SAYS_ALL.test(said)) return false;
        forgets.push({ what: part.forget, said });
        return true;
      case "first_view":
        if (!known.hasAnswer) return false;
        return ask({ kind: "pin" });
      case "open_view":
        return ask({ kind: "view", view: part.view ?? "briefing", whatIf: null });
      case "try_amount":
        return ask({
          ...{ kind: "view", view: part.view ?? "goal", whatIf: amountOf(part.amount, said) },
        });
      case "ask_target":
        return ask({ kind: "show", what: "goal" });
      case "ask_attention":
        return ask({ kind: "show", what: "attention" });
      case "ask_memory":
        return ask({ kind: "show", what: "memory" });
    }
    function ask(statement: Statement): true {
      commands.push({ statement, said });
      return true;
    }
  }
  /**
   * "My limit is four days. Whatever goes over it should stand out, by source." The second part is about the rule of the first, and only together they
   * say all of it.
   */
  function joined(all_: readonly Omit<Heard, "also">[]): Heard[] {
    const isRule = ({ is }: Pick<Part, "is">) => is === "watch_records";
    const isWhole = ({ field, amount, op }: Part) =>
      field !== undefined && amount !== undefined && op !== undefined;
    const rules = all_.filter((part) => isRule(part) && isWhole(part));
    const [rule] = rules;
    const isOne = rules.every(
      (one) => one.field === rule?.field && one.amount === rule?.amount && one.op === rule?.op,
    );
    const parts_ = all_.filter(
      (part) =>
        isRule(part) &&
        !isWhole(part) &&
        (part.field === undefined || part.field === rule?.field) &&
        part.amount === undefined,
    );
    if (!rule || !isOne || parts_.length === 0) return all_.map((part) => ({ ...part, also: [] }));
    const by = [...rules, ...parts_].flatMap((part) => part.by ?? [])[0];
    const period = [...rules, ...parts_].flatMap((part) => part.period ?? [])[0];
    const whole = {
      ...rule,
      ...(by !== undefined && { by }),
      ...(period !== undefined && { period }),
      also: [...rules.slice(1), ...parts_].map(({ said }) => said),
    };
    return all_.flatMap((part) =>
      part === rule
        ? [whole]
        : rules.includes(part) || parts_.includes(part)
          ? []
          : [{ ...part, also: [] }],
    );
  }
  /** What a thought names that is nowhere in the statement: a column, a way to see things, or an amount. */
  function lostIn(said: string): string[] {
    const amounts = contents.flatMap((one) =>
      one.kind === "goal" ? [one.target] : one.kind === "flag" ? [one.value] : [],
    );
    const isThere = (values: ReadonlySet<string>) => amounts.some((one) => values.has(one));
    return [
      ...passedOver(said, contents, profile),
      ...amountsSaid(said, profile).flatMap(({ words, values }) =>
        isThere(values) ? [] : [words],
      ),
    ];
  }
  /** "I want 2,000" has the amount 2000. */
  function names(said: string, words: string): boolean {
    return holds(said, words) || amountsSaid(said, profile).some((one) => one.words === words);
  }
  /** What is lost as the person has said it: "in a table" and not "table", unless the same words also say what was understood. */
  function phraseOf(words: string, clause: string, lost: readonly string[]): string {
    const phrase = clause
      .split(/[,;:،؛]\s+|\s+(?:and|but|so|then|with)\s+/iu)
      .find((one) => names(one, words));
    if (phrase === undefined) return words;
    const named = [
      ...passedOver(phrase, [], profile),
      ...amountsSaid(phrase, profile).map((one) => one.words),
    ];
    return named.every((one) => lost.includes(one)) ? phrase : words;
  }
  /** "One or two sentences are enough" has numbers that are no amounts. */
  function likings(): string[] {
    const isLiking = ({ is }: Part) =>
      ["charts", "tables", "short_answers", "full_answers"].includes(is);
    return heard
      .filter((part) => isLiking(part) && used.includes(part.said))
      .map(({ said }) => said)
      .filter((said) => passedOver(said, [LIKED, ANSWERED], profile).length === 0);
  }
  function add(content: FocusContent, said: string): true {
    contents.push(content);
    saidFor.set(content, said);
    return true;
  }

  /** A model can misread an amount. One that the person has not said is never proposed as theirs, and the one of another wish not for this one. */
  function amountOf(amount: string | undefined, said: string): string | null {
    const exact = toDecimal((amount ?? "").replace(/[,_\s]/g, ""));
    const plain = exact && toText(exact);
    const here = numbersIn([withoutPeriods(said, dateIn(profile)?.range)]);
    return plain && (here.size > 0 ? here : numbersIn([text])).has(plain) ? plain : null;
  }
  function warnOfCurrency(said: string, unit: string | null): void {
    const wrong = otherCurrency(said, unit);
    if (wrong && !notes.some(({ en }) => en === wrong.en)) notes.push(wrong);
  }

  /** What a column is followed by. `said` are the words for it, if they are only about the column. */
  function measured(name: string | undefined, said: string | null): FocusMeasure | null {
    if (name === undefined) return null;
    if (/^records?$/i.test(name)) return COUNT;
    const field = fieldOf(profile, name);
    const measure = field ? measureOf(field) : null;
    if (!field || !measure) return null;
    if (said !== null) {
      if (!standsFor(said, field)) return null;
      explain(said, field);
    }
    return measure;
  }

  /** The one column that the words of a part name, for a model that has quoted it and not said which it is. */
  function columnIn({ said, is }: Part): string | undefined {
    // "Profit before net sales" names both, and the second one matters less.
    const second = is === "matters" || is === "matters_less" ? comparedWith(said) : null;
    const own =
      second === null || !said.includes(second)
        ? said
        : is === "matters_less"
          ? second
          : said.slice(0, said.lastIndexOf(second));
    const words = tokens(own);
    const able =
      is === "divide_by"
        ? breakdownsIn(profile)
        : ["matters", "matters_less", "target", "limit"].includes(is)
          ? profile.fields.filter((field) => measureOf(field) !== null)
          : is === "watch_records"
            ? flagsIn(profile)
            : [];
    const [only, ...others] = able.filter(({ name }) => placeOf(spoken(name), words) !== -1);
    return others.length === 0 ? only?.name : undefined;
  }

  /** Whether these words can mean the column: they name it, or whatever else they name of its kind belongs to another part. */
  function standsFor(said: string, field: FieldProfile): boolean {
    const words = tokens(said);
    if (isNamedIn(words, field.name)) return true;
    return profile.fields
      .filter(isLike(field))
      .every(
        (other) =>
          other === field ||
          placeOf(spoken(other.name), words) === -1 ||
          heard.some((part) => part.field === other.name && holds(part.said, said)),
      );
  }
  /** "Revenue" for "Net Sales" is the model's reading, so it is said. So is its choice, if a word is in the names of several columns. */
  function explain(said: string, field: FieldProfile): void {
    const words = tokens(said);
    if (placeOf(spoken(field.name), words) !== -1) return;
    const name = isolated(plainName(field));
    const shared = words.filter((word) => isPartOf(word, field.name));
    if (shared.length > 0) {
      const [other] = profile.fields
        .filter(isLike(field))
        .filter(
          (one) =>
            one !== field &&
            shared.some((word) => isPartOf(word, one.name)) &&
            placeOf(spoken(one.name), words) === -1,
        );
      if (other)
        notes.push({
          en: `I took “${isolated(shared.join(" "))}” for ${name}. It could also be ${isolated(plainName(other))}, which you can choose under Edit.`,
          ar: `فهمت إن «${isolated(shared.join(" "))}» معناها ${name}. ممكن كمان تكون ${isolated(plainName(other))}، وتقدر تختارها من «تعديل».`,
        });
      return;
    }
    // The rules know which word of a longer thought is the name of no column.
    const clause = thoughts.find((one) => holds(one, said));
    const open = clause === undefined ? [] : (own?.unknown.get(clause) ?? []);
    const short = said.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "");
    const word = open.length === 1 ? open[0] : words.length <= 4 ? short : undefined;
    const note =
      word === undefined
        ? {
            en: `I understood ${name} here, although you have not named it.`,
            ar: `فهمت إن قصدك ${name}، مع إنك ما ذكرتش اسمه.`,
          }
        : {
            en: `I took “${isolated(word)}” for ${name}.`,
            ar: `فهمت إن «${isolated(word)}» معناها ${name}.`,
          };
    if (!notes.some(({ en }) => en === note.en)) notes.push(note);
  }

  function change(index: number, next: FocusContent): void {
    const before = contents[index];
    const said = before && saidFor.get(before);
    if (said !== undefined) saidFor.set(next, said);
    contents[index] = next;
  }

  /** "Count them by shift" can come as a part of its own. It belongs to the rule that was said with it. */
  function divideRules(): void {
    const places = heard.filter(({ is }) => is === "divide_by");
    for (const [index, content] of contents.entries()) {
      if (content.kind !== "flag" || content.by !== null) continue;
      const rule = heard.find(({ is, field }) => is === "watch_records" && field === content.field);
      const place =
        places.find(({ clause }) => clause !== null && clause === rule?.clause) ??
        (places.length === 1 ? places[0] : undefined);
      const by = breakdownsIn(profile).find(({ name }) => name === place?.field)?.name;
      if (!by) continue;
      change(index, { ...content, by });
      if (place?.clause !== null && place?.clause === rule?.clause) {
        const alone = contents.findIndex((one) => one.kind === "breakdown" && one.field === by);
        if (alone !== -1) contents.splice(alone, 1);
      }
    }
  }

  /** A column that was said together with a target or a rule, and is in none of them, divides it. */
  function accountForColumns(): void {
    for (const { said, also, is, field } of heard) {
      if (!["target", "limit", "watch_records"].includes(is)) continue;
      const words = tokens([said, ...also].join(" "));
      const places = breakdownsIn(profile).filter(
        ({ name }) => name !== field && placeOf(spoken(name), words) !== -1,
      );
      const [place, ...others] = places;
      if (!place || others.length > 0) continue;
      const at = contents.findIndex((one) => one.kind === "flag" && one.field === field);
      const rule = contents[at];
      if (is === "watch_records" && rule?.kind === "flag") {
        if (rule.by === null) change(at, { ...rule, by: place.name });
      } else if (!contents.some(({ kind }) => kind === "breakdown")) {
        contents.push({ kind: "breakdown", field: place.name });
      }
    }
  }

  function periodIn(said: string): ReturnType<typeof periodOf> {
    const range = dateIn(profile)?.range;
    const found = mainPeriod(said, range);
    if (found) return { period: found.period, every: found.every };
    // "May" and "march" are other words as well. The rules above know that, and only English ones.
    const month = tokens(said)
      .filter((word) => /\p{Script=Arabic}/u.test(word))
      .flatMap((word) => monthOf(word) ?? [])[0];
    const year = /(?:19|20)\d{2}/.exec(text)?.[0] ?? range?.to.slice(0, 4);
    if (month === undefined || year === undefined) return null;
    return periodOf(`${year}-${String(month).padStart(2, "0")}`, text);
  }
}

/** A part whose words the person has said, with the thought that they belong to, and with other words about the same thing. */
type Heard = Part & { clause: string | null; also: readonly string[] };
const LIKED: FocusContent = { kind: "look", prefer: "charts" };
const ANSWERED: FocusContent = { kind: "answers", length: "short" };

const tokens = (text: string): string[] => wordsIn(flat(text));
const holds = (text: string, part: string): boolean => placeOf(tokens(part), tokens(text)) !== -1;
/** A text without these parts of it. */
const cutOut = (text: string, parts: readonly string[]): string =>
  parts.reduce((rest, part) => {
    const plain = part.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "").toLowerCase();
    const at = plain === "" ? -1 : rest.toLowerCase().indexOf(plain);
    return at === -1 ? rest : `${rest.slice(0, at)} … ${rest.slice(at + plain.length)}`;
  }, text);
/** Columns that could be meant in its place: amounts for an amount, and what things are divided by for a division. */
const isLike = (field: FieldProfile) => (other: FieldProfile) =>
  measureOf(field) !== null ? measureOf(other) !== null : other.can.group;
/** One word of a longer name, such as "sales" of "Net Sales". */
const isPartOf = (word: string, name: string): boolean =>
  spoken(name).some((own) => own.length >= 3 && isWordFor(own, word));
const isNamedIn = (words: readonly string[], name: string): boolean =>
  placeOf(spoken(name), words) !== -1 || words.some((word) => isPartOf(word, name));

/** What joins a thought to the one before, and says nothing where it stands alone. */
const JOINING = /^(?:(?:and|but|so|then|also|plus)\s+)+/iu;
const SAYS_ALL =
  /(?<!\p{L})(?:all|everything|anything|whole|preferences|memor(?:y|ies)|about me|you know)(?!\p{L})|(?<!\p{L})(?:ال)?كل|تفضيل|ذاكر/iu;

/** Whether a month is all there is for a person to say, and never for a model to conclude. */
const SAYS_COMPLETE =
  /(?<!\p{L})(?:complete|completed|closed|final|finished|done|missing|everything|all (?:in|there|of it|records)|(?:ال)?كامل[ةه]?|مكتمل[ةه]?|مقفول[ةه]?|خلصان[ةه]?|خلص|ناقص|كل)(?!\p{L})/iu;

/** The period that a model has understood, if the person has named it: its month by name, its quarter or its year. */
function periodOf(
  wanted: string | undefined,
  text: string,
): { period: FocusPeriod; every: GoalPeriod } | null {
  if (wanted === undefined) return null;
  const words = wordsIn(flat(text));
  if (wanted === "latest_complete") {
    const isSaid =
      /complete|full|closed|finished|whole/iu.test(text) ||
      words.some((word) => /^(?:ال)?(?:كامل|مقفول|خلصان|مكتمل)/u.test(word));
    return isSaid ? { period: { kind: "latest_complete" }, every: "month" } : null;
  }
  const span = wholePeriod(wanted);
  if (!span) return null;
  const isMonth = /^\d{4}-\d{2}$/.test(wanted);
  const isSaid = isMonth
    ? words.some((word) => monthOf(word) === Number(wanted.slice(5))) || text.includes(wanted)
    : wanted.includes("-Q")
      ? /q[1-4]|quarter/iu.test(text) || words.some((word) => /^(?:ال)?ربع$/u.test(word))
      : text.includes(wanted);
  const isOtherYear = /(?:19|20)\d{2}/.test(text) && !text.includes(wanted.slice(0, 4));
  return isSaid && !isOtherYear
    ? {
        period: { kind: "fixed", ...span },
        every: isMonth ? "month" : wanted.includes("-Q") ? "quarter" : "year",
      }
    : null;
}

/** Names of columns and ways to see them. Amounts are not needed to choose a plan, so the model does not hear of a target. */
export function personForModel(contents: readonly FocusContent[], { fields }: DatasetProfile) {
  const isHere = (name: string | null) =>
    name !== null && fields.some((field) => field.name === name);
  const matters = contents
    .flatMap((one) => (one.kind === "metrics" ? one.measures : []))
    .flatMap(({ field }) => (field !== null && isHere(field) ? [field] : []));
  const looksBy = contents.flatMap((one) =>
    one.kind === "breakdown" && isHere(one.field) ? [one.field] : [],
  )[0];
  const calls = contents.flatMap((one) =>
    one.kind === "meaning" && isHere(one.field) ? [{ field: one.field, means: one.means }] : [],
  );
  const person = {
    ...(matters.length > 0 && { matters }),
    ...(looksBy !== undefined && { looksBy }),
    // So that "the longest duration" finds the column that they call so.
    ...(calls.length > 0 && { calls }),
  };
  return Object.keys(person).length > 0 ? { person } : {};
}
