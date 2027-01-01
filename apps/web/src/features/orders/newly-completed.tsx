import type { Order } from "@myside/contracts";
import { PackageCheck } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { useRecent } from "./use-recent";

interface Completed {
  customer: string;
  count: number;
}

export function completedBetween(before: readonly Order[], after: readonly Order[]): Completed[] {
  const earlier = new Map(before.map((order) => [order.id, order.completed]));
  return after.flatMap(({ id, customer, completed: now }) => {
    const count = now - (earlier.get(id) ?? now);
    return count > 0 ? [{ customer, count }] : [];
  });
}

/** What was recorded as completed since the orders were last read, by this person or anyone else. */
export const useNewlyCompleted = (orders: readonly Order[] | undefined): Completed[] =>
  useRecent(orders, completedBetween);

export function NewlyCompleted({ completed }: { completed: readonly Completed[] }) {
  const { t, formatNumber, formatList } = useI18n();
  const parts = completed.map(({ customer, count }) =>
    t.orders.unitsFor(t.units.units(count, formatNumber), customer),
  );
  return (
    // Always present, so that a screen reader hears what appears in it.
    <div role="status" className="*:mt-5">
      {parts.length > 0 && (
        <Notice tone="safe" icon={PackageCheck} title={t.orders.justCompleted(formatList(parts))}>
          <p>{t.orders.justCompletedHelp}</p>
        </Notice>
      )}
    </div>
  );
}
