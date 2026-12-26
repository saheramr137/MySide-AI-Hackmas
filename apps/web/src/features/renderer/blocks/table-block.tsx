import { transitionName, type BlockProps } from "./block-props";
import { FieldValueView } from "./field-value";

const cell = "px-3 text-start first:ps-5 last:pe-5 sm:px-5";

export function TableBlock({ dataset, fields, records }: BlockProps) {
  return (
    <table className="w-full">
      <caption className="sr-only">{dataset.label}</caption>
      <thead>
        <tr className="border-b text-sm text-muted-foreground">
          <th scope="col" className={`${cell} py-3 font-normal`}>
            {dataset.titleLabel}
          </th>
          {fields.map((field) => (
            <th key={field.key} scope="col" className={`${cell} py-3 font-normal sm:w-44`}>
              {field.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {records.map((record) => (
          <tr
            key={record.id}
            className="border-b last:border-b-0"
            style={{ viewTransitionName: transitionName(dataset, record) }}
          >
            <th scope="row" className={`${cell} py-4 font-medium wrap-anywhere`}>
              <bdi>{record.title}</bdi>
            </th>
            {fields.map((field) => (
              <td key={field.key} className={`${cell} py-4 text-sm`}>
                <FieldValueView value={record.values[field.key]} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
