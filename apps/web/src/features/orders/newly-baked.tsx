import type { Order } from "@myside/contracts";
import { CookingPot } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { useRecent } from "./use-recent";

interface Baked {
  customer: string;
  count: number;
}

export function bakedBetween(before: readonly Order[], after: readonly Order[]): Baked[] {
  const completed = new Map(before.map((order) => [order.id, order.completed]));
  return after.flatMap(({ id, customer, completed: now }) => {
    const count = now - (completed.get(id) ?? now);
    return count > 0 ? [{ customer, count }] : [];
  });
}

/** What was recorded as baked since the orders were last read, by this person or anyone else. */
export const useNewlyBaked = (orders: readonly Order[] | undefined): Baked[] =>
  useRecent(orders, bakedBetween);

export function NewlyBaked({ baked }: { baked: readonly Baked[] }) {
  const { t, formatNumber, formatList } = useI18n();
  const parts = baked.map(({ customer, count }) =>
    t.orders.cookiesFor(t.units.cookies(count, formatNumber), customer),
  );
  return (
    // Always present, so that a screen reader hears what appears in it.
    <div role="status" className="*:mt-5">
      {parts.length > 0 && (
        <Notice tone="safe" icon={CookingPot} title={t.orders.justBaked(formatList(parts))}>
          <p>{t.orders.justBakedHelp}</p>
        </Notice>
      )}
    </div>
  );
}
