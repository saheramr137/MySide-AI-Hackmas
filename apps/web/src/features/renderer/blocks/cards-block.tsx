import { transitionName, type BlockProps } from "./block-props";
import { FieldValueView } from "./field-value";

export function CardsBlock({ dataset, fields, records }: BlockProps) {
  return (
    <ul aria-label={dataset.label} className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
      {records.map((record) => (
        <li
          key={record.id}
          data-emphasized={record.emphasized || undefined}
          className="flex min-h-32 flex-col justify-between gap-6 rounded-lg border p-4 data-emphasized:border-transparent data-emphasized:bg-urgent-surface"
          style={{ viewTransitionName: transitionName(dataset, record) }}
        >
          <h2 className="text-lg leading-snug font-medium wrap-anywhere">
            <bdi>{record.title}</bdi>
          </h2>
          {fields.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              {fields.map((field) => (
                <div key={field.key} className="col-span-2 grid grid-cols-subgrid items-center">
                  <dt className="text-muted-foreground">{field.label}</dt>
                  <dd>
                    <FieldValueView value={record.values[field.key]} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </li>
      ))}
    </ul>
  );
}
