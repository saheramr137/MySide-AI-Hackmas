import { EyeOff } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import type { DataRecord } from "../dataset";
import { transitionName, type BlockProps } from "./block-props";
import { FieldValueView } from "./field-value";

const cell = "px-2.5 text-start first:ps-4 last:pe-4 @md:px-4 @md:first:ps-5 @md:last:pe-5";

export function TableBlock({ dataset, fields, records, renderAction }: BlockProps) {
  const { t } = useI18n();

  const row = (record: DataRecord, hidden = false) => (
    <tr
      key={record.id}
      data-hidden={hidden || undefined}
      className="border-t border-dashed transition-colors hover:bg-subtle/60 not-data-hidden:border-solid data-hidden:text-urgent"
      style={{ viewTransitionName: transitionName(dataset, record) }}
    >
      <th scope="row" className={`${cell} py-4 text-base font-semibold wrap-anywhere`}>
        <bdi>{record.title}</bdi>
        {hidden && (
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <EyeOff aria-hidden className="size-4 shrink-0" />
            {t.view.hidden}
          </span>
        )}
      </th>
      {fields.map((field) => (
        <td key={field.key} className={`${cell} py-4 text-sm`}>
          <FieldValueView value={record.values[field.key]} hidden={hidden} />
        </td>
      ))}
      {renderAction && <td className={`${cell} py-4`}>{!hidden && renderAction(record.id)}</td>}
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
            {fields.map((field) => (
              <th key={field.key} scope="col" className={`${cell} py-2.5 font-medium`}>
                {field.label}
              </th>
            ))}
            {renderAction && (
              <th scope="col" className={cell}>
                <span className="sr-only">{t.view.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {records.map((record) => row(record))}
          {dataset.omitted?.map((record) => row(record, true))}
        </tbody>
      </table>
    </div>
  );
}
