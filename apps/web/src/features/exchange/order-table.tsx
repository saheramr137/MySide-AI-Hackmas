import type { ImportedOrder } from "@myside/contracts";
import { Clock, Hash, Type } from "lucide-react";
import { useI18n } from "@/i18n/i18n";

interface OrderTableProps<Row extends ImportedOrder> {
  caption: string;
  rows: readonly Row[];
  /** Columns with numbers, after the customer. */
  numbers: readonly { label: string; value: (row: Row) => number }[];
  /** Adds a last line with the sums. */
  total?: string;
}

const cell = "px-2 text-start first:ps-4 last:pe-4 @md:px-4 @md:first:ps-5 @md:last:pe-5";
const sign = "me-1.5 inline size-3.5 align-[-0.125em] opacity-70 @max-md:hidden";

/** Orders as a file has them, one line for each. Fits a small phone: the number of the order is below the customer there. */
export function OrderTable<Row extends ImportedOrder>(props: OrderTableProps<Row>) {
  const { caption, rows, numbers, total } = props;
  const { t, formatNumber, formatClockTime } = useI18n();
  // With several numbers there is no room for the pickup on a phone, so it moves below the customer.
  const isWide = numbers.length > 1;
  const pickup = isWide ? "@max-md:hidden" : "";
  return (
    <div className="@container overflow-x-auto rounded-xl border">
      <table className="w-full">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-subtle text-sm text-muted-foreground">
            <th scope="col" className={`${cell} py-2.5 font-medium`}>
              <Type aria-hidden className={sign} />
              {t.orders.record}
            </th>
            {numbers.map(({ label }) => (
              <th key={label} scope="col" className={`${cell} py-2.5 font-medium`}>
                <Hash aria-hidden className={sign} />
                {label}
              </th>
            ))}
            <th scope="col" className={`${cell} py-2.5 font-medium ${pickup}`}>
              <Clock aria-hidden className={sign} />
              {t.orders.pickup}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t transition-colors hover:bg-subtle/60">
              <th scope="row" className={`${cell} py-2.5 font-semibold wrap-anywhere`}>
                <bdi>{row.customer}</bdi>
                <span className="block text-sm font-normal text-muted-foreground">
                  <bdi>{row.number}</bdi>
                  {isWide && (
                    <span className="block tabular-nums @md:hidden">
                      {formatClockTime(row.pickupTime)}
                    </span>
                  )}
                </span>
              </th>
              {numbers.map(({ label, value }) => (
                <td key={label} className={`${cell} py-2.5 text-sm tabular-nums`}>
                  {formatNumber(value(row))}
                </td>
              ))}
              <td className={`${cell} py-2.5 text-sm tabular-nums ${pickup}`}>
                {formatClockTime(row.pickupTime)}
              </td>
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr className="border-t bg-subtle">
              <th scope="row" className={`${cell} py-3 font-semibold`}>
                {total}
              </th>
              {numbers.map(({ label, value }) => (
                <td key={label} className={`${cell} py-3 text-sm font-semibold tabular-nums`}>
                  {formatNumber(rows.reduce((sum, row) => sum + value(row), 0))}
                </td>
              ))}
              <td className={pickup} />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
