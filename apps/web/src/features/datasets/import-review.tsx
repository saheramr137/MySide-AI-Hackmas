import { Check, CircleAlert, CircleHelp, Lock } from "lucide-react";
import { useId, useState } from "react";
import { DecisionBar } from "@/components/decision-bar";
import { Button, Point } from "@/components/ui/button";
import { useMe } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";
import {
  columnNameKey,
  IMPORT_LIMITS,
  type ConfirmImportRequest,
  type DatasetSummary,
  type DatasetFieldClass,
  type ImportPreview,
  type ColumnReading,
} from "@myside/contracts";
import {
  amountReading,
  CurrencyChoice,
  DecimalChoice,
  Labelled,
  openKind,
  type ReadingDetails,
} from "./reading-fields";
import { select, textField } from "@/components/ui/field";

type Ready = Extract<ImportPreview, { status: "ready" }>;
export type Confirmed = Omit<ConfirmImportRequest, "actionId">;

interface ImportReviewProps {
  preview: Ready;
  /** From the name of the file. */
  suggestedTitle: string;
  /** Imported datasets, to which this file can add a version. */
  existing: readonly DatasetSummary[];
  isSaving: boolean;
  /** Why it could not be saved. */
  problem: string | null;
  onConfirm: (confirmed: Confirmed) => void;
  onCancel: () => void;
}

interface ColumnChoice extends ReadingDetails {
  index: number;
  name: string;
  isKept: boolean;
  reading: ColumnReading;
  /** The reading was filled in, so that the question about the currency is in sight. The person has not chosen it. */
  isFilledIn: boolean;
  fieldClass: DatasetFieldClass;
}

const READINGS: ColumnReading[] = [
  "auto",
  "text",
  "quantity",
  "number",
  "money",
  "percent",
  "day_first",
  "month_first",
];
const AMOUNTS: readonly ColumnReading[] = ["quantity", "number", "money", "percent"];
const CLASSES: DatasetFieldClass[] = ["personal", "internal", "public"];

/** One line for each column of the file. Where there is room its parts stand under the heads of a table. */
const LINE =
  "grid-cols-[1.25rem_minmax(0,1fr)] gap-3 px-4 @xl:grid-cols-[1.25rem_repeat(3,minmax(0,1fr))] @3xl:grid-cols-[1.25rem_repeat(2,minmax(0,1.1fr))_minmax(0,0.9fr)_minmax(0,1.5fr)] @3xl:gap-x-4";
/** Beside the box where it fits, and otherwise on the next line, never under the box. */
const FIELD = "min-w-0 @max-xl:col-start-2";
/** From the first field to the end of the line. */
const ACROSS = "col-start-2 min-w-0 @xl:-col-end-1";

/** What is sent. A reading that was only filled in is left to the values. */
function readingOf({ reading, currency, decimal, isFilledIn }: ColumnChoice) {
  if (isFilledIn && !currency && !decimal) return { reading: "auto" as const };
  return {
    reading,
    ...(reading === "money" && currency && { currency }),
    ...(AMOUNTS.includes(reading) && decimal && { decimal }),
  };
}

/** Whether MySide would still have to ask before it calculates with the column. */
function isOpen({ toConfirm }: Ready["columns"][number], choice: ColumnChoice): boolean {
  const { reading, currency, decimal } = readingOf(choice);
  if (reading === "text") return false;
  return toConfirm.some(({ kind }) =>
    kind === "currency_symbol"
      ? !currency
      : kind === "decimal_mark"
        ? !decimal
        : reading === "auto",
  );
}

/** Everything about a file that a person has to agree to. Until then nothing is saved. */
export function ImportReview(props: ImportReviewProps) {
  const { preview, suggestedTitle, existing, isSaving, problem, onConfirm, onCancel } = props;
  const { t, formatNumber } = useI18n();
  const words = t.data.importing;
  const canShare = useMe().permissions.includes("datasets.share");
  const id = useId();
  const [title, setTitle] = useState(suggestedTitle);
  const [replacedId, setReplacedId] = useState("");
  const [isShared, setIsShared] = useState(false);
  const [columns, setColumns] = useState<ColumnChoice[]>(() =>
    preview.columns.map(({ index, name, type, toConfirm }) => {
      const isFilledIn = toConfirm.some(
        ({ kind }) => kind === "currency_symbol" || kind === "decimal_mark",
      );
      return {
        index,
        name,
        isKept: true,
        reading: isFilledIn ? amountReading(type) : "auto",
        isFilledIn,
        currency: "",
        decimal: "",
        // Nobody has said yet that it can be seen by others.
        fieldClass: "personal",
      };
    }),
  );
  const [isChecked, setIsChecked] = useState(false);

  const kept = columns.filter(({ isKept }) => isKept);
  const names = kept.map(({ name }) => columnNameKey(name));
  const isRepeated = (name: string) =>
    columnNameKey(name) === "" || names.filter((other) => other === columnNameKey(name)).length > 1;
  const mistake = !title.trim()
    ? words.needName
    : kept.length === 0
      ? words.needColumns
      : kept.some(({ name }) => isRepeated(name))
        ? words.sameNames
        : null;
  const shown = (isChecked && mistake) || problem;
  const change = (index: number, part: Partial<ColumnChoice>) =>
    setColumns((current) =>
      current.map((one) => (one.index === index ? { ...one, ...part } : one)),
    );

  function submit() {
    setIsChecked(true);
    if (mistake) return;
    const replaced = existing.find((one) => one.id === replacedId);
    onConfirm({
      title: title.trim(),
      replaces: replaced ? { datasetId: replaced.id, version: replaced.version } : null,
      shared: isShared,
      columns: kept.map((column) => ({
        index: column.index,
        name: column.name.trim(),
        ...readingOf(column),
        fieldClass: column.fieldClass,
      })),
    });
  }

  return (
    <form
      className="@container flex flex-col gap-7"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div>
        <h2 className="heading-lead">{words.review}</h2>
        <p className="text-pretty text-muted-foreground">
          {words.found(formatNumber(preview.rowCount), formatNumber(preview.columns.length))}{" "}
          {words.reviewHelp}
        </p>
      </div>
      <div className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
        <Labelled id={`${id}-title`} label={words.name}>
          <input
            id={`${id}-title`}
            value={title}
            maxLength={80}
            dir="auto"
            aria-invalid={isChecked && !title.trim()}
            aria-describedby={`${id}-problem`}
            className={textField}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Labelled>
        {existing.length > 0 && (
          <Labelled id={`${id}-target`} label={words.saveAs}>
            <select
              id={`${id}-target`}
              value={replacedId}
              className={select}
              onChange={(event) => {
                setReplacedId(event.target.value);
                const replaced = existing.find((one) => one.id === event.target.value);
                if (replaced) setTitle(replaced.title);
              }}
            >
              <option value="">{words.asNew}</option>
              {existing.map((one) => (
                <option key={one.id} value={one.id}>
                  {words.asVersion(one.title)}
                </option>
              ))}
            </select>
          </Labelled>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <p className="flex max-w-[54rem] gap-2 text-sm text-pretty text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
          {canShare ? words.classHelp : words.classHelpAlone}
        </p>
        <div className="overflow-hidden rounded-xl border">
          {/* Every field has a label of its own as well, which is hidden from the eye where this line says it. */}
          <div
            aria-hidden
            className={`${LINE} hidden border-b bg-subtle py-2.5 text-sm font-medium text-muted-foreground @3xl:grid`}
          >
            <span />
            <span>{words.columnName}</span>
            <span>{words.readAs}</span>
            <span>{words.fieldClass}</span>
            <span>{words.samples}</span>
          </div>
          <ul className="divide-y">
            {preview.columns.map((column) => {
              const own = columns.find(({ index }) => index === column.index);
              if (!own) return null;
              const key = `${id}-${column.index}`;
              const facts = [
                column.renamed && words.renamed[column.renamed],
                column.type && words.looksLike(t.data.types[column.type]),
                column.missing > 0 && words.missing(formatNumber(column.missing)),
                column.formulas > 0 && words.formulas(formatNumber(column.formulas)),
              ].filter((fact) => typeof fact === "string");
              return (
                <li key={column.index} className={`${LINE} grid py-4 @3xl:py-3`}>
                  <input
                    type="checkbox"
                    checked={own.isKept}
                    aria-label={words.include(`\u2068${own.name}\u2069`)}
                    className="focus-ring mt-9.5 size-5 shrink-0 cursor-pointer rounded-sm accent-primary @3xl:mt-2"
                    onChange={(event) => change(column.index, { isKept: event.target.checked })}
                  />
                  <Labelled hasHead id={`${key}-name`} label={words.columnName}>
                    <input
                      id={`${key}-name`}
                      value={own.name}
                      maxLength={IMPORT_LIMITS.nameLength}
                      dir="auto"
                      disabled={!own.isKept}
                      aria-invalid={isChecked && own.isKept && isRepeated(own.name)}
                      aria-describedby={`${id}-problem`}
                      className={textField}
                      onChange={(event) => change(column.index, { name: event.target.value })}
                    />
                  </Labelled>
                  <div className={FIELD}>
                    <Labelled hasHead id={`${key}-reading`} label={words.readAs}>
                      <select
                        id={`${key}-reading`}
                        value={own.reading}
                        disabled={!own.isKept}
                        className={select}
                        onChange={(event) =>
                          change(column.index, {
                            reading: event.target.value as ColumnReading,
                            isFilledIn: false,
                          })
                        }
                      >
                        {READINGS.map((reading) => (
                          <option key={reading} value={reading}>
                            {words.readings[reading]}
                          </option>
                        ))}
                      </select>
                    </Labelled>
                  </div>
                  <div className={FIELD}>
                    <Labelled hasHead id={`${key}-class`} label={words.fieldClass}>
                      <select
                        id={`${key}-class`}
                        value={own.fieldClass}
                        disabled={!own.isKept}
                        className={select}
                        onChange={(event) =>
                          change(column.index, {
                            fieldClass: event.target.value as DatasetFieldClass,
                          })
                        }
                      >
                        {CLASSES.map((one) => (
                          <option key={one} value={one}>
                            {words.classes[one]}
                          </option>
                        ))}
                      </select>
                    </Labelled>
                  </div>
                  <div
                    className={`${ACROSS} flex flex-col gap-0.5 text-sm @3xl:col-auto @3xl:py-1.5`}
                  >
                    <p className="wrap-anywhere">
                      <span className="text-muted-foreground @3xl:sr-only">{words.samples}: </span>
                      {column.samples.length === 0
                        ? t.data.answer.noValue
                        : column.samples.map((sample, index) => (
                            <span key={index}>
                              {index > 0 && ", "}
                              <bdi>{sample}</bdi>
                            </span>
                          ))}
                    </p>
                    {facts.length > 0 && (
                      <p className="flex flex-wrap gap-x-4 text-muted-foreground">
                        {facts.map((fact) => (
                          <span key={fact}>{fact}</span>
                        ))}
                      </p>
                    )}
                  </div>
                  {own.isKept && AMOUNTS.includes(own.reading) && (
                    <div
                      className={`${ACROSS} grid gap-3 empty:hidden @md:grid-cols-2 @xl:grid-cols-3`}
                    >
                      {own.reading === "money" && (
                        <CurrencyChoice
                          id={`${key}-currency`}
                          value={own.currency}
                          options={openKind(column.toConfirm, "currency_symbol")?.options}
                          onChange={(currency) => change(column.index, { currency })}
                        />
                      )}
                      {openKind(column.toConfirm, "decimal_mark") && (
                        <DecimalChoice
                          id={`${key}-decimal`}
                          value={own.decimal}
                          onChange={(decimal) =>
                            change(column.index, { decimal: decimal as ColumnChoice["decimal"] })
                          }
                        />
                      )}
                    </div>
                  )}
                  {own.isKept && isOpen(column, own) && (
                    <p className={`${ACROSS} flex gap-2 text-sm text-urgent`}>
                      <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {words.unclear}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {canShare && (
        <label className="flex max-w-prose cursor-pointer gap-3 rounded-xl border p-4 transition-colors hover:border-input has-checked:border-primary has-checked:bg-proposed">
          <input
            type="checkbox"
            checked={isShared}
            className="focus-ring mt-0.5 size-5 shrink-0 cursor-pointer rounded-sm accent-primary"
            onChange={(event) => setIsShared(event.target.checked)}
          />
          <span>
            <span className="font-semibold">{words.share}</span>
            <span className="block text-sm text-muted-foreground">{words.shareHelp}</span>
          </span>
        </label>
      )}
      <DecisionBar
        note={words.notYet}
        isWorking={isSaving}
        message={
          <div
            id={`${id}-problem`}
            role="alert"
            className="basis-full px-1 pt-0.5 text-sm text-destructive empty:hidden"
          >
            {shown && (
              <p className="flex gap-2">
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                {shown}
              </p>
            )}
          </div>
        }
      >
        <Button type="submit" disabled={isSaving}>
          {isSaving ? words.confirming : words.confirm}
          <Point icon={Check} />
        </Button>
        <Button type="button" variant="outline" disabled={isSaving} onClick={onCancel}>
          {words.another}
        </Button>
      </DecisionBar>
    </form>
  );
}
