import { minutesUntil, type Order } from "@myside/contracts";
import { cn } from "cn";
import type { CSSProperties } from "react";
import { MAX_MARKS, seriesColor } from "@/components/units";
import { useI18n } from "@/i18n/i18n";

/** Enough to see what is coming; the records below hold the rest. A narrow page has room for two. */
const MAX_STOPS = 4;
const MAX_STOPS_NARROW = 2;

/** How many of the others are named. An import can bring hundreds. */
const MAX_ALSO_DUE = 4;

interface PickupBriefProps {
  orders: readonly Order[];
  clock: string;
}

/** What is left to bake and when it is due, on a line whose lengths are real minutes. */
export function PickupBrief({ orders, clock }: PickupBriefProps) {
  const { t, formatNumber, formatClockTime, formatList } = useI18n();
  const open = orders
    .filter((order) => order.completed < order.quantity)
    .toSorted((a, b) => a.pickupTime.localeCompare(b.pickupTime));
  const times = [...new Set(open.map((order) => order.pickupTime))].toSorted().slice(0, MAX_STOPS);
  const [next] = times;
  if (next === undefined) {
    // Nothing has been baked where nobody has ordered.
    const text = orders.length === 0 ? t.orders.noneYet : t.orders.allBaked;
    return <p className="heading-lead">{text}</p>;
  }

  const left = (order: Order) => order.quantity - order.completed;
  const cookies = (count: number) => t.units.cookies(count, formatNumber);
  const stops = (least: string) => (time: string, index: number) => {
    const minutes = Math.max(0, minutesUntil(time, times[index - 1] ?? clock));
    return `minmax(${least}, ${minutes}fr)`;
  };
  const columns = {
    "--narrow": `auto ${times.slice(0, MAX_STOPS_NARROW).map(stops("min(4.5rem, 36%)")).join(" ")}`,
    "--wide": `minmax(4rem, auto) ${times.map(stops("5.25rem")).join(" ")}`,
  } as CSSProperties;
  /** What the line has no room for is still said, because it can be just as urgent. */
  const alsoDue = (room: number) => {
    const shown = times.slice(0, room);
    const rest = open.filter((order) => !shown.includes(order.pickupTime));
    const what = rest
      .slice(0, MAX_ALSO_DUE)
      .map((order) =>
        t.orders.arrivedFor(
          cookies(left(order)),
          order.customer,
          formatClockTime(order.pickupTime),
        ),
      );
    const unnamed = rest.length - what.length;
    if (unnamed > 0) {
      const orders = t.exchange.orders(unnamed, formatNumber);
      what.push(t.orders.more({ count: formatNumber(unnamed), orders }));
    }
    return what.length > 0 && t.orders.alsoDue(formatList(what));
  };
  const toBake = open.reduce((sum, order) => sum + left(order), 0);

  return (
    <div className="flex flex-col gap-5">
      <p className="heading-lead text-balance">
        {t.orders.brief(cookies(toBake), minutesUntil(next, clock), formatNumber)}
      </p>
      {/* Three shared rows: cookies, the line, names. So the line stays straight however long a name is. */}
      <ol
        aria-label={t.orders.schedule}
        className="grid grid-cols-(--narrow) text-sm @md:grid-cols-(--wide)"
        style={columns}
      >
        <li className="row-span-3 grid grid-rows-subgrid">
          <Line dot="bg-you" start className="row-start-2" />
          <div className="row-start-3">
            <p className="mt-2 font-semibold">{t.orders.now}</p>
            <p className="text-muted-foreground tabular-nums">{formatClockTime(clock)}</p>
          </div>
        </li>
        {times.map((time, index) => (
          <li
            key={time}
            className={cn(
              "row-span-3 grid grid-rows-subgrid text-end",
              index >= MAX_STOPS_NARROW && "@max-md:hidden",
            )}
          >
            <span
              aria-hidden
              className="mb-3 flex flex-wrap-reverse content-start justify-end gap-1 ps-1 @md:ps-3"
            >
              {open.map(
                (order) =>
                  order.pickupTime === time && (
                    <Cookies
                      key={order.id}
                      perRow={times.length > 2 ? 3 : 4}
                      count={left(order)}
                      series={orders.indexOf(order)}
                    />
                  ),
              )}
            </span>
            <Line dot="bg-foreground" />
            <div>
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
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground empty:hidden @md:hidden">
        {alsoDue(MAX_STOPS_NARROW)}
      </p>
      <p className="text-sm text-muted-foreground empty:hidden @max-md:hidden">
        {alsoDue(MAX_STOPS)}
      </p>
    </div>
  );
}

interface CookiesProps {
  count: number;
  series: number;
  perRow: number;
}

/** An order's unbaked cookies, in the color it also has on the trays. */
function Cookies({ count, series, perRow }: CookiesProps) {
  if (count > MAX_MARKS) return null;
  return (
    <span
      className="grid grid-cols-[repeat(var(--columns),auto)] gap-1"
      style={{ "--columns": Math.min(count, perRow) } as CSSProperties}
    >
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={`size-3 rounded-full shadow-unit @md:size-5 ${seriesColor(series)}`}
        />
      ))}
    </span>
  );
}

interface LineProps {
  dot: string;
  start?: boolean;
  className?: string;
}

function Line({ dot, start = false, className }: LineProps) {
  return (
    <span aria-hidden className={cn("flex items-center", start && "flex-row-reverse", className)}>
      <span className="h-px flex-1 bg-input/60" />
      <span className={`size-2.5 rounded-full ${dot}`} />
    </span>
  );
}
