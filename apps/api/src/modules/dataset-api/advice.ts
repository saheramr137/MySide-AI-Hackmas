import type { AnswerText } from "@myside/contracts";
import { add, compare, ofInteger, toDecimal, type Decimal } from "../datasets/decimal.js";
import { fieldsOf, type Plan } from "../datasets/plan.js";
import { shownPeriod } from "../datasets/pointing.js";
import type { DatasetProfile } from "../datasets/profile.js";
import type { Result } from "../datasets/result.js";
import { percentOf } from "./answer-text.js";
import { isolated, percent, WORDS, type Line } from "./answer-words.js";

/*
 * For somebody who asks what to do. The data can show which parts are the largest and which have grown, and no more: whether one of them can be changed is
 * in no table. So this says what was calculated, says that it is no advice, and never guesses why.
 */

const ZERO = ofInteger(0);
const MOST = 3;

export function adviceOf(
  plan: Plan,
  profile: DatasetProfile,
  run: (plan: unknown) => Result,
): AnswerText {
  const told: AnswerText = [];
  const both = (kind: AnswerText[number]["kind"], of: (say: typeof WORDS.en) => string) =>
    told.push({ kind, text: { en: of(WORDS.en), ar: of(WORDS.ar) } });
  if (plan.kind === "summary" && plan.groupBy.length === 1 && !plan.groupBy[0]?.bucket) {
    const [division] = plan.groupBy;
    const measure = plan.measures.find(({ op }) => op === "sum" || op === "count");
    const adds = (name: string) => {
      const field = profile.fields.find((one) => one.name === name);
      return !field?.unadded && !field?.level && !field?.totalsOnly;
    };
    if (division && measure && fieldsOf(measure).every(adds)) {
      sayLargest(measure.as);
      sayRisen(measure.as);
    }
  }
  both("note", ({ advice }) => advice.isTheirs);
  return told;

  function sayLargest(as: string) {
    const result = run({ ...plan, limit: 200 });
    if (result.kind !== "summary" || result.groups.length < result.total) return;
    const lines = result.groups.flatMap(({ by: [name = null], figures }) => {
      const figure = figures[as];
      const value = figure && "value" in figure ? toDecimal(figure.value ?? "") : null;
      return name !== null && value ? [{ name: String(name), value }] : [];
    });
    const [first] = lines.toSorted((one, other) => compare(other.value, one.value));
    const all = lines.reduce<Decimal>((sum, { value }) => add(sum, value), ZERO);
    const share =
      first && lines.length > 1 && lines.every(({ value }) => value.units >= 0n)
        ? percentOf(first.value, all)
        : null;
    if (!first || share === null) return;
    const line = { name: isolated(first.name), at: "", value: "" };
    both("comparison", ({ advice }) => advice.largest(line, percent(share)));
  }

  /** What has more than in the period before, where the records reach back to it. */
  function sayRisen(as: string) {
    const period = shownPeriod(plan, profile);
    const range = period && profile.fields.find(({ name }) => name === period.field)?.range;
    if (!period || !range || range.from > period.before.to || plan.kind !== "summary") return;
    const { field, from, to, before } = period;
    const result = run({
      ...plan,
      where: plan.where.filter((one) => one.field !== field),
      measures: plan.measures.filter((one) => one.as === as),
      compare: { field, current: { from, to }, previous: before },
      sort: [{ measure: as, direction: "desc", of: "change" }],
      limit: 200,
    });
    if (result.kind !== "summary") return;
    const risen = result.groups.flatMap(({ by: [name = null], figures }) => {
      const figure = figures[as];
      if (name === null || !figure || !("current" in figure)) return [];
      const change = toDecimal(figure.change.value ?? "");
      return change && change.units > 0n
        ? [
            {
              name: isolated(String(name)),
              value: figure.change.value ?? "",
              unit: figure.change.unit,
            },
          ]
        : [];
    });
    if (risen.length === 0) return;
    both("comparison", (say) =>
      say.advice.rose(
        risen.slice(0, MOST).map(({ name, value, unit }): Line => ({
          name,
          at: "",
          value: `+${say.amount(value, unit)}`,
        })),
        say.period(before),
      ),
    );
  }
}
