import { CircleDot, Clock, EyeOff, Grid2x2, ListChecks, Type, type LucideIcon } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import type { DataRecord, FieldValue } from "../dataset";
import { transitionName, type BlockProps } from "./block-props";
import { FieldValueView } from "./field-value";

// The first and the last column stand on the edge of the page that the table is part of, if it has one.
const cell =
  "px-2.5 text-start first:ps-[var(--gutter,1rem)] last:pe-[var(--gutter,1rem)] @md:px-4 @md:first:ps-[var(--gutter,1.25rem)] @md:last:pe-[var(--gutter,1.25rem)]";
const row = "py-[var(--row,1rem)]";

/** What kind of value a column has, for the eye. The name of the column says it in words. */
const SIGNS: Record<FieldValue["kind"], LucideIcon> = {
  text: Type,
  status: CircleDot,
  time: Clock,
  progress: ListChecks,
  slots: Grid2x2,
};

export function TableBlock({ dataset, fields, records, renderAction }: BlockProps) {
  const { t } = useI18n();

  const line = (record: DataRecord, hidden = false) => (
    <tr
      key={record.id}
      data-hidden={hidden || undefined}
      className="border-t border-dashed transition-colors hover:bg-subtle/60 not-data-hidden:border-solid data-hidden:text-urgent"
      style={{ viewTransitionName: transitionName(dataset, record) }}
    >
      <th scope="row" className={`${cell} ${row} text-base font-semibold wrap-anywhere`}>
        <bdi>{record.title}</bdi>
        {hidden && (
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <EyeOff aria-hidden className="size-4 shrink-0" />
            {t.view.hidden}
          </span>
        )}
      </th>
      {fields.map((field) => (
        <td key={field.key} className={`${cell} ${row} text-sm`}>
          <FieldValueView value={record.values[field.key]} hidden={hidden} />
        </td>
      ))}
      {renderAction && <td className={`${cell} ${row}`}>{!hidden && renderAction(record.id)}</td>}
    </tr>
  );

  return (
    // Fits every supported width. Only enlarged text can make it scroll, and then only the table does.
    <div className="overflow-x-auto">
      <table className="w-full">
        <caption className="sr-only">{dataset.label}</caption>
        <thead>
          <tr className="bg-subtle text-sm text-muted-foreground">
            <th scope="col" className={`${cell} py-2.5 font-medium`}>
              {dataset.titleLabel}
            </th>
            {fields.map((field) => {
              const kind = records.find(({ values }) => values[field.key])?.values[field.key]?.kind;
              const Sign = kind && SIGNS[kind];
              return (
                <th key={field.key} scope="col" className={`${cell} py-2.5 font-medium`}>
                  {Sign && (
                    <Sign
                      aria-hidden
                      className="me-1.5 inline size-3.5 align-[-0.125em] opacity-70 max-sm:hidden"
                    />
                  )}
                  {field.label}
                </th>
              );
            })}
            {renderAction && (
              <th scope="col" className={cell}>
                <span className="sr-only">{t.view.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {records.map((record) => line(record))}
          {dataset.omitted?.map((record) => line(record, true))}
        </tbody>
      </table>
    </div>
  );
}
