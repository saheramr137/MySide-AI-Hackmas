import {
  FocusViewSchema,
  type FlagOp,
  type FocusContent,
  type FocusMeasure,
  type FocusPeriod,
  type FocusResponse,
  type GoalPeriod,
} from "@myside/contracts";
import { useId, useState, type ReactNode } from "react";
import { select, textField } from "@/components/ui/field";
import { useI18n } from "@/i18n/i18n";
import { amountTyped, keyOfMeasure, plainText } from "./figures";

export type Options = FocusResponse["options"];
const LENGTHS: readonly GoalPeriod[] = ["month", "quarter", "year"];
const OPS: readonly FlagOp[] = ["more_than", "at_least", "less_than", "at_most"];

interface ContentFieldsProps {
  content: FocusContent;
  /** What there is to choose from in this data. Without it, only what needs no column can be changed. */
  options: Options | undefined;
  /** What cannot be used as it stands, such as an amount that is no number, is empty: see `isFilled`. */
  onChange: (content: FocusContent) => void;
}
/** Whether everything that it needs is there. */
export const isFilled = (content: FocusContent) =>
  !("target" in content && content.target === "") &&
  !("value" in content && content.value === "") &&
  !("means" in content && content.means === "") &&
  !("through" in content && content.through === "") &&
  !(
    content.kind === "situation" &&
    (content.when.trim().length < 4 || !Object.values(content.then).some(Boolean))
  );

/** One thing that is remembered, as something to fill in. The same fields serve a new rule, a proposal and a change. */
export function ContentFields({ content, options, onChange }: ContentFieldsProps) {
  const { t, locale } = useI18n();
  const words = t.focus.known;
  const { measures = [], breakdowns = [], flags = [], periods = [] } = options ?? {};
  const measureOf = (key: string) =>
    measures.find(({ measure }) => keyOfMeasure(measure) === key)?.measure;
  const measureOptions = measures.map(({ measure, text }) => (
    <option key={keyOfMeasure(measure)} value={keyOfMeasure(measure)}>
      {plainText(text[locale])}
    </option>
  ));
  const choose = (
    label: string,
    value: string,
    onChoose: (value: string) => void,
    all: ReactNode,
  ) => (
    <Labelled label={label}>
      {(id) => (
        <select
          id={id}
          className={select}
          value={value}
          onChange={({ target }) => onChoose(target.value)}
        >
          {all}
        </select>
      )}
    </Labelled>
  );

  /** The latest one, the latest complete one, or one by its name. */
  const periodField = (
    every: GoalPeriod,
    period: FocusPeriod | undefined,
    onChoose: (period: FocusPeriod, every: GoalPeriod) => void,
  ) => {
    const named = periods.filter((one) => one.every === every);
    const value = period?.kind === "fixed" ? period.from : (period?.kind ?? "latest");
    return choose(
      words.period,
      value,
      (next) => {
        const chosen = named.find((one) => one.period.from === next);
        onChoose(
          chosen
            ? { kind: "fixed", ...chosen.period }
            : { kind: next === "latest_complete" ? "latest_complete" : "latest" },
          every,
        );
      },
      <>
        <option value="latest">{words.periodKinds.latest}</option>
        <option value="latest_complete">{words.periodKinds.latest_complete}</option>
        {period?.kind === "fixed" && !named.some((one) => one.period.from === period.from) && (
          <option value={period.from}>{period.from}</option>
        )}
        {named.map((one) => (
          <option key={one.period.from} value={one.period.from}>
            {plainText(one.name[locale])}
          </option>
        ))}
      </>,
    );
  };
  const everyField = (every: GoalPeriod, onChoose: (every: GoalPeriod) => void) =>
    choose(
      words.every,
      every,
      (next) => onChoose(LENGTHS.find((one) => one === next) ?? every),
      LENGTHS.map((one) => (
        <option key={one} value={one}>
          {words.periods[one]}
        </option>
      )),
    );
  /** A named month is none of the quarters, so another length begins again with the latest. */
  const within = (period: FocusPeriod | undefined): FocusPeriod =>
    period?.kind === "latest_complete" ? period : { kind: "latest" };

  switch (content.kind) {
    case "metrics":
      return ([0, 1] as const).map((place) => (
        <div key={place} className="contents">
          {choose(
            place === 0 ? words.first : words.second,
            content.measures[place] ? keyOfMeasure(content.measures[place]) : "",
            (key) => {
              const chosen = measureOf(key);
              const others = content.measures.filter(
                (one, index) =>
                  index !== place && (!chosen || keyOfMeasure(one) !== keyOfMeasure(chosen)),
              );
              const next = chosen ? others.toSpliced(place, 0, chosen) : others;
              if (next.length > 0) onChange({ ...content, measures: next.slice(0, 4) });
            },
            <>
              {place === 1 && <option value="">{words.nothing}</option>}
              {measureOptions}
            </>,
          )}
        </div>
      ));
    case "goal":
      return (
        <>
          {measures.length > 0 &&
            choose(
              t.focus.why.measure,
              keyOfMeasure(content.measure),
              (key) => {
                const measure: FocusMeasure | undefined = measureOf(key);
                if (measure) onChange({ ...content, measure, unit: undefined });
              },
              measureOptions,
            )}
          {choose(
            words.kind,
            content.isLimit ? "limit" : "target",
            (next) => onChange({ ...content, isLimit: next === "limit" }),
            <>
              <option value="target">{words.kinds.target}</option>
              <option value="limit">{words.kinds.limit}</option>
            </>,
          )}
          <Amount
            label={content.isLimit ? words.limit : words.amount}
            unit={
              measures.find(
                ({ measure }) => keyOfMeasure(measure) === keyOfMeasure(content.measure),
              )?.unit ?? null
            }
            value={content.target}
            onChange={(target) => onChange({ ...content, target })}
          />
          {everyField(content.every, (every) =>
            onChange({ ...content, every, period: within(content.period) }),
          )}
          {periods.length > 0 &&
            periodField(content.every, content.period, (period) =>
              onChange({ ...content, period }),
            )}
        </>
      );
    case "flag":
      return (
        <>
          {choose(
            words.field,
            content.field,
            (field) => onChange({ ...content, field, unit: undefined }),
            flags.map(({ field }) => (
              <option key={field} value={field}>
                {field}
              </option>
            )),
          )}
          {choose(
            words.when,
            content.op,
            (next) => onChange({ ...content, op: OPS.find((one) => one === next) ?? content.op }),
            OPS.map((op) => (
              <option key={op} value={op}>
                {words.ops[op]}
              </option>
            )),
          )}
          <Amount
            label={words.value}
            unit={flags.find(({ field }) => field === content.field)?.unit ?? null}
            value={content.value}
            canBeZero
            onChange={(value) => onChange({ ...content, value })}
          />
          {choose(
            words.by,
            content.by ?? "",
            (by) => onChange({ ...content, by: by || null }),
            <>
              <option value="">{words.noDivision}</option>
              {breakdowns.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </>,
          )}
          {everyField(content.every, (every) =>
            onChange({ ...content, every, period: within(content.period) }),
          )}
          {periodField(content.every, content.period, (period) => onChange({ ...content, period }))}
        </>
      );
    case "breakdown":
      return choose(
        words.by,
        content.field,
        (field) => onChange({ ...content, field }),
        breakdowns.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        )),
      );
    case "look":
      return choose(
        words.prefer,
        content.prefer,
        (next) => onChange({ ...content, prefer: next === "tables" ? "tables" : "charts" }),
        <>
          <option value="charts">{words.looks.charts}</option>
          <option value="tables">{words.looks.tables}</option>
        </>,
      );
    case "answers":
      return choose(
        words.answers,
        content.length,
        (next) => onChange({ ...content, length: next === "full" ? "full" : "short" }),
        <>
          <option value="short">{words.lengths.short}</option>
          <option value="full">{words.lengths.full}</option>
        </>,
      );
    case "layout":
      return choose(
        words.view,
        content.view,
        (next) => onChange({ ...content, view: FocusViewSchema.parse(next) }),
        FocusViewSchema.options.map((view) => (
          <option key={view} value={view}>
            {t.focus.views.names[view]}
          </option>
        )),
      );
    case "situation": {
      const own = t.focus.situation;
      const { view, prefer, length, by } = content.then;
      /** Whatever is left as usual is not part of it. */
      const wish = (then: typeof content.then) => onChange({ ...content, then });
      const usual = <option value="">{own.usual}</option>;
      return (
        <>
          <Labelled label={own.when}>
            {(id) => (
              <input
                id={id}
                defaultValue={content.when}
                maxLength={120}
                className={textField}
                onChange={({ target }) => onChange({ ...content, when: target.value.trim() })}
              />
            )}
          </Labelled>
          {choose(
            words.prefer,
            prefer ?? "",
            (next) =>
              wish({
                ...content.then,
                prefer: (["charts", "tables"] as const).find((one) => one === next),
              }),
            <>
              {usual}
              <option value="charts">{words.looks.charts}</option>
              <option value="tables">{words.looks.tables}</option>
            </>,
          )}
          {choose(
            words.answers,
            length ?? "",
            (next) =>
              wish({
                ...content.then,
                length: (["short", "full"] as const).find((one) => one === next),
              }),
            <>
              {usual}
              <option value="short">{words.lengths.short}</option>
              <option value="full">{words.lengths.full}</option>
            </>,
          )}
          {choose(
            words.view,
            view ?? "",
            (next) => wish({ ...content.then, view: FocusViewSchema.safeParse(next).data }),
            <>
              {usual}
              {FocusViewSchema.options.map((one) => (
                <option key={one} value={one}>
                  {t.focus.views.names[one]}
                </option>
              ))}
            </>,
          )}
          {breakdowns.length > 0 &&
            choose(
              words.by,
              by ?? "",
              (next) => wish({ ...content.then, by: next || undefined }),
              <>
                {usual}
                {breakdowns.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </>,
            )}
        </>
      );
    }
    case "meaning":
      return (
        <Labelled label={`${words.means} (${content.field})`}>
          {(id) => (
            <input
              id={id}
              defaultValue={content.means}
              maxLength={60}
              className={textField}
              onChange={({ target }) => onChange({ ...content, means: target.value.trim() })}
            />
          )}
        </Labelled>
      );
    case "coverage":
      return (
        <Labelled label={words.through}>
          {(id) => (
            <input
              id={id}
              type="date"
              defaultValue={content.through ?? ""}
              className={textField}
              onChange={({ target }) => onChange({ ...content, through: target.value, open: null })}
            />
          )}
        </Labelled>
      );
    // What belongs to an answer is made by asking, and can only be forgotten.
    case "first_view":
    case "watch":
      return null;
  }
}
/** What can be changed by hand. The others can only be forgotten, because they stand for an answer. */
export const canBeChanged = ({ kind }: FocusContent) => kind !== "first_view" && kind !== "watch";

export function Amount({
  label,
  unit,
  value,
  canBeZero = false,
  onChange,
}: {
  label: string;
  unit: string | null;
  value: string;
  canBeZero?: boolean;
  /** Empty while it is no amount. */
  onChange: (amount: string) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(value);
  const isWrong = text.trim() !== "" && amountTyped(text, canBeZero) === null;
  return (
    <Labelled
      label={unit ? `${label} (${unit})` : label}
      error={isWrong ? t.focus.guided.needsAmount : null}
    >
      {(id, described) => (
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={isWrong}
          aria-describedby={described}
          className={textField}
          onChange={({ target }) => {
            setText(target.value);
            onChange(amountTyped(target.value, canBeZero) ?? "");
          }}
        />
      )}
    </Labelled>
  );
}

export function Labelled({
  label,
  error = null,
  children,
}: {
  label: string;
  error?: string | null;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-40 flex-1 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id, error ? `${id}-error` : undefined)}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
