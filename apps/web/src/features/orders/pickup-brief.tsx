import type { Order } from "@myside/contracts";
import type { CSSProperties } from "react";
import { MAX_MARKS, seriesColor } from "@/components/units";
import { useI18n } from "@/i18n/i18n";
import { minutesUntil } from "@/lib/clock";

/** Enough to see what is coming; the records below hold the rest. */
const MAX_STOPS = 4;

interface PickupBriefProps {
  orders: readonly Order[];
  clock: string;
}

/** What is left to bake and when it is due, on a line whose lengths are real minutes. */
export function PickupBrief({ orders, clock }: PickupBriefProps) {
  const { t, formatNumber, formatClockTime } = useI18n();
  const open = orders
    .filter((order) => order.completed < order.quantity)
    .toSorted((a, b) => a.pickupTime.localeCompare(b.pickupTime));
  const times = [...new Set(open.map((order) => order.pickupTime))].toSorted().slice(0, MAX_STOPS);
  const [next] = times;
  if (next === undefined) return <p className="text-xl font-semibold">{t.orders.allBaked}</p>;

  const left = (order: Order) => order.quantity - order.completed;
  const cookies = (count: number) => t.units.cookies(count, formatNumber);
  const toBake = open.reduce((sum, order) => sum + left(order), 0);

  return (
    <div className="flex flex-col gap-5">
      <p className="text-xl font-semibold text-balance">
        {t.orders.brief(cookies(toBake), minutesUntil(next, clock), formatNumber)}
      </p>
      <ol aria-label={t.orders.schedule} className="flex items-stretch text-sm">
        <li className="flex w-16 shrink-0 flex-col justify-end sm:w-20">
          <Line dot="bg-primary" start />
          <p className="mt-2 font-semibold text-primary">{t.orders.now}</p>
          <p className="text-muted-foreground tabular-nums">{formatClockTime(clock)}</p>
        </li>
        {times.map((time, index) => (
          <li
            key={time}
            className="flex min-w-18 basis-0 flex-col justify-end text-end"
            style={{ flexGrow: Math.max(0, minutesUntil(time, times[index - 1] ?? clock)) }}
          >
            <span aria-hidden className="mb-3 flex flex-wrap-reverse justify-end gap-1 ps-3">
              {open.map(
                (order, series) =>
                  order.pickupTime === time && (
                    <Cookies key={order.id} count={left(order)} series={series} />
                  ),
              )}
            </span>
            <Line dot="bg-foreground" />
            {open
              .filter((order) => order.pickupTime === time)
              .map((order) => (
                <p key={order.id} className="mt-2 font-semibold wrap-anywhere">
                  <bdi>{order.customer}</bdi>{" "}
                  <span className="font-normal text-muted-foreground tabular-nums">
                    {formatNumber(left(order))}
                  </span>
                </p>
              ))}
            <p className="text-muted-foreground tabular-nums">{formatClockTime(time)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** An order's unbaked cookies, in the color it also has on the trays. */
function Cookies({ count, series }: { count: number; series: number }) {
  if (count > MAX_MARKS) return null;
  return (
    <span className="grid grid-cols-[repeat(var(--columns),auto)] gap-1" style={columns(count)}>
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={`size-3 rounded-full shadow-unit @md:size-5 ${seriesColor(series)}`}
        />
      ))}
    </span>
  );
}

const columns = (count: number) => ({ "--columns": Math.min(count, 4) }) as CSSProperties;

function Line({ dot, start = false }: { dot: string; start?: boolean }) {
  return (
    <span aria-hidden className={`flex items-center ${start ? "flex-row-reverse" : ""}`}>
      <span className="h-0.5 flex-1 bg-border" />
      <span className={`size-2.5 rounded-full ${dot}`} />
    </span>
  );
}
