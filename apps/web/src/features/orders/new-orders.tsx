import type { Order, Simulation } from "@myside/contracts";
import { BellPlus } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { useRecent } from "./use-recent";

function arrivedBetween(before: readonly Order[], after: readonly Order[]): Order[] {
  const known = new Set(before.map(({ id }) => id));
  return after.filter(({ id }) => !known.has(id));
}

export const useNewOrders = (orders: readonly Order[] | undefined) =>
  useRecent(orders, arrivedBetween);

/** More than this would be a list that nobody reads or listens to. */
const MOST_NAMED = 3;

interface NewOrdersProps {
  arrived: readonly Order[];
  /** What the view in use shows of these records. Null for the original view, and until it has been tested on them. */
  simulation: Simulation | null;
}

/** Says that work has been added, and whether the person's own view keeps it in sight. */
export function NewOrders({ arrived, simulation }: NewOrdersProps) {
  const { t, formatNumber, formatClockTime, formatList } = useI18n();
  const what = arrived.map(({ customer, quantity, pickupTime }) =>
    t.orders.arrivedFor(
      t.units.cookies(quantity, formatNumber),
      customer,
      formatClockTime(pickupTime),
    ),
  );
  const isHidden = arrived.some(({ id }) =>
    simulation?.hidden.some(({ orderId }) => orderId === id),
  );
  const isMany = arrived.length > MOST_NAMED;
  const title = isMany
    ? t.orders.manyArrived(t.exchange.orders(arrived.length, formatNumber))
    : t.orders.justArrived(formatList(what));
  const seen = isMany
    ? isHidden
      ? t.orders.manyHidden
      : t.orders.manyVisible
    : isHidden
      ? t.orders.arrivedHidden
      : t.orders.arrivedVisible;
  return (
    // Always present, so that a screen reader hears what appears in it.
    <div role="status" className="*:mt-5">
      {what.length > 0 && (
        <Notice icon={BellPlus} title={title}>
          {simulation && <p>{seen}</p>}
        </Notice>
      )}
    </div>
  );
}
