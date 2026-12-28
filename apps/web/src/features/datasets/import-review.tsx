import { CircleAlert, CircleHelp } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import {
  IMPORT_LIMITS,
  type ConfirmImportRequest,
  type DatasetSummary,
  type DatasetFieldClass,
  type ImportPreview,
  type ColumnReading,
} from "@myside/contracts";
import { select, textField } from "./select";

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

interface ColumnChoice {
  index: number;
  name: string;
  isKept: boolean;
  reading: ColumnReading;
  fieldClass: DatasetFieldClass;
}

const READINGS: ColumnReading[] = ["auto", "text", "number", "day_first", "month_first"];
const CLASSES: DatasetFieldClass[] = ["personal", "internal", "public"];
const sameName = (name: string) => name.normalize("NFKC").trim().toLowerCase();

/** Everything about a file that a person has to agree to. Until then nothing is saved. */
export function ImportReview(props: ImportReviewProps) {
  const { preview, suggestedTitle, existing, isSaving, problem, onConfirm, onCancel } = props;
  const { t, formatNumber } = useI18n();
  const words = t.data.importing;
  const id = useId();
  const [title, setTitle] = useState(suggestedTitle);
  const [replacedId, setReplacedId] = useState("");
  const [isShared, setIsShared] = useState(false);
  const [columns, setColumns] = useState<ColumnChoice[]>(() =>
    preview.columns.map(({ index, name }) => ({
      index,
      name,
      isKept: true,
      reading: "auto",
      // Nobody has said yet that it can be seen by others.
      fieldClass: "personal",
    })),
  );
  const [isChecked, setIsChecked] = useState(false);

  const kept = columns.filter(({ isKept }) => isKept);
  const names = kept.map(({ name }) => sameName(name));
  const isRepeated = (name: string) =>
    sameName(name) === "" || names.filter((other) => other === sameName(name)).length > 1;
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
      columns: kept.map(({ index, name, reading, fieldClass }) => ({
        index,
        name: name.trim(),
        reading,
        fieldClass,
      })),
    });
  }

  return (
    <form
      className="@container flex flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div>
        <h2 className="text-xl font-semibold">{words.review}</h2>
        <p className="text-muted-foreground">
          {words.found(formatNumber(preview.rowCount), formatNumber(preview.columns.length))}{" "}
          {words.reviewHelp}
        </p>
      </div>
      <div className="grid gap-4 @xl:grid-cols-2">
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
      <p className="text-sm text-muted-foreground">{words.classHelp}</p>
      <ul className="divide-y overflow-hidden rounded-lg border">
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
            <li key={column.index} className="flex gap-3 p-4">
              <input
                type="checkbox"
                checked={own.isKept}
                aria-label={words.include(`\u2068${own.name}\u2069`)}
                className="focus-ring mt-7 size-5 shrink-0 cursor-pointer rounded-sm accent-primary"
                onChange={(event) => change(column.index, { isKept: event.target.checked })}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="grid gap-3 @2xl:grid-cols-3">
                  <Labelled id={`${key}-name`} label={words.columnName}>
                    <input
                      id={`${key}-name`}
                      value={own.name}
                      maxLength={IMPORT_LIMITS.nameLength}
                      dir="auto"
                      disabled={!own.isKept}
                      aria-invalid={isChecked && own.isKept && isRepeated(own.name)}
                      aria-describedby={`${id}-problem`}
                      className={`${textField} aria-invalid:border-destructive`}
                      onChange={(event) => change(column.index, { name: event.target.value })}
                    />
                  </Labelled>
                  <Labelled id={`${key}-reading`} label={words.readAs}>
                    <select
                      id={`${key}-reading`}
                      value={own.reading}
                      disabled={!own.isKept}
                      className={select}
                      onChange={(event) =>
                        change(column.index, { reading: event.target.value as ColumnReading })
                      }
                    >
                      {READINGS.map((reading) => (
                        <option key={reading} value={reading}>
                          {words.readings[reading]}
                        </option>
                      ))}
                    </select>
                  </Labelled>
                  <Labelled id={`${key}-class`} label={words.fieldClass}>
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
                {column.unclear && own.isKept && own.reading === "auto" && (
                  <p className="flex gap-2 text-sm text-urgent">
                    <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {words.unclear}
                  </p>
                )}
                <p className="text-sm wrap-anywhere">
                  <span className="text-muted-foreground">{words.samples}: </span>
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
                  <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                    {facts.map((fact) => (
                      <span key={fact}>{fact}</span>
                    ))}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <label className="flex cursor-pointer gap-3">
        <input
          type="checkbox"
          checked={isShared}
          className="focus-ring mt-0.5 size-5 shrink-0 cursor-pointer rounded-sm accent-primary"
          onChange={(event) => setIsShared(event.target.checked)}
        />
        <span>
          {words.share}
          <span className="block text-sm text-muted-foreground">{words.shareHelp}</span>
        </span>
      </label>
      <div id={`${id}-problem`} role="alert" className="text-destructive empty:hidden">
        {shown && (
          <p className="flex gap-2">
            <CircleAlert aria-hidden className="mt-1 size-4 shrink-0" />
            {shown}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSaving}>
          {isSaving ? words.confirming : words.confirm}
        </Button>
        <Button type="button" variant="outline" disabled={isSaving} onClick={onCancel}>
          {words.another}
        </Button>
      </div>
    </form>
  );
}

function Labelled({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
