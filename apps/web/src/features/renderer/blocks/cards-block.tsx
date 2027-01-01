import { cn } from "cn";
import { EyeOff } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";
import type { DataRecord, Dataset, FieldDefinition } from "../dataset";
import { transitionName, type BlockProps } from "./block-props";
import { FieldValueView } from "./field-value";

export function CardsBlock({ dataset, fields, records, renderAction }: BlockProps) {
  return (
    // Columns follow the space the workspace has, not the size of the screen.
    <ul
      aria-label={dataset.label}
      className="grid gap-4 p-[var(--gutter,1rem)] sm:p-[var(--gutter,1.25rem)] @md:grid-cols-2 @2xl:grid-cols-3"
    >
      {records.map((record) => (
        <Card
          key={record.id}
          dataset={dataset}
          fields={fields}
          record={record}
          action={renderAction?.(record.id)}
        />
      ))}
      {dataset.omitted?.map((record) => (
        <Card key={record.id} dataset={dataset} fields={fields} record={record} hidden />
      ))}
    </ul>
  );
}

interface CardProps {
  dataset: Dataset;
  fields: readonly FieldDefinition[];
  record: DataRecord;
  hidden?: boolean;
  action?: ReactNode;
}

function Card({ dataset, fields, record, hidden = false, action }: CardProps) {
  const { t } = useI18n();
  // A picture of the contents leads; the facts line up below it.
  const pictures = fields.filter(({ key }) => record.values[key]?.kind === "slots");
  const facts = fields.filter((field) => !pictures.includes(field));

  return (
    <li
      className={cn(
        "flex flex-col gap-4 rounded-lg border p-4",
        hidden
          ? "border-dashed border-urgent"
          : record.emphasized
            ? "border-transparent bg-urgent-surface"
            : "bg-card",
      )}
      style={{ viewTransitionName: transitionName(dataset, record) }}
    >
      <div>
        {hidden && (
          <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-urgent">
            <EyeOff aria-hidden className="size-4 shrink-0" />
            {t.view.hidden}
          </p>
        )}
        <h2 className="text-lg font-semibold wrap-anywhere">
          <bdi>{record.title}</bdi>
        </h2>
      </div>
      {pictures.map((field) => (
        <div key={field.key} className="text-sm">
          <FieldValueView value={record.values[field.key]} hidden={hidden} />
        </div>
      ))}
      {facts.length > 0 && (
        <dl className="mt-auto grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t pt-3 text-sm">
          {facts.map((field) => (
            <div key={field.key} className="col-span-2 grid grid-cols-subgrid items-baseline">
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd>
                <FieldValueView value={record.values[field.key]} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {action}
    </li>
  );
}
