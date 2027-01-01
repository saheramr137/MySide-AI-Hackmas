/*
 * Orders of a shop that does not exist: 5,000 records with 27 columns, the same on every machine. The totals here are added up from
 * the records in whole piasters, without the engine, so that they can prove it wrong.
 */

/** A small generator of numbers that always gives the same ones (mulberry32). */
export function dice(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    whole: (from: number, to: number) => from + Math.floor(next() * (to - from + 1)),
    pick: <Value>(values: readonly Value[]): Value => values[Math.floor(next() * values.length)]!,
    chance: (share: number) => next() < share,
  };
}

const FIRST = "Amira Bassel Dina Eslam Farida Gamal Hana Ibrahim Jana Khaled Laila Mazen".split(
  " ",
);
const LAST = "Adly Badr Darwish Ezzat Fikry Ghaly Hamdy Kassem".split(" ");
const PLACES = [
  ["Cairo", ["Maadi", "Nasr City", "Heliopolis"]],
  ["Giza", ["Dokki", "Haram"]],
  ["Alexandria", ["Smouha", "Miami"]],
  ["Dakahlia", ["Talkha"]],
] as const;
const GOODS = [
  ["Electronics", ["Headphones", "Keyboard", "Webcam"], [90_000, 420_000]],
  ["Home", ["Lamp", "Kettle", "Blanket"], [25_000, 160_000]],
  ["Beauty", ["Shampoo", "Perfume"], [9_000, 95_000]],
  ["Sports", ["Yoga mat", "Dumbbells"], [30_000, 210_000]],
] as const;
export const CHANNELS = ["Store", "App", "Website"] as const;

const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const money = (piasters: number) =>
  `${piasters < 0 ? "-" : ""}${Math.floor(Math.abs(piasters) / 100)}.${String(Math.abs(piasters) % 100).padStart(2, "0")}`;

export interface Order {
  date: string;
  channel: (typeof CHANNELS)[number];
  category: string;
  governorate: string;
  quantity: number;
  unitPrice: number;
  net: number;
  /** Null for a record without it. */
  profit: number | null;
  cells: string[];
}

export const RETAIL_COLUMNS = [
  ...["Order ID", "Order Date", "Ship Date", "Customer Name", "Customer Email", "Customer Segment"],
  ...[
    "Governorate",
    "City",
    "Branch",
    "Channel",
    "Product Category",
    "Product Name",
    "Brand",
    "SKU",
  ],
  ...["Quantity", "Unit Price (EGP)", "Gross Sales (EGP)", "Discount (%)", "Discount Amount (EGP)"],
  ...["Net Sales (EGP)", "Unit Cost (EGP)", "Total Cost (EGP)", "Profit (EGP)", "Payment Method"],
  ...["Order Status", "Returned", "Rating"],
];

/** From July to December 2026. The store earns the most in November, and the website sells the most. */
export function retailOrders(count = 5_000): Order[] {
  const { whole, pick, chance } = dice(20_261_231);
  const first = Date.UTC(2026, 6, 1);
  return Array.from({ length: count }, (_, index) => {
    const ordered = first + whole(0, 183) * 86_400_000;
    const [governorate, cities] = pick(PLACES);
    const [category, products, [low, high]] = pick(GOODS);
    const channel = pick([
      "Store",
      "Store",
      "Store",
      "App",
      "App",
      "App",
      "Website",
      "Website",
      "Website",
      "Website",
    ] as const);
    const product = pick(products);
    const quantity = whole(1, 6);
    const unitPrice = whole(low / 100, high / 100) * 100;
    const gross = unitPrice * quantity;
    const discountPercent = pick([0, 0, 0, 5, 10, 15]);
    const discount = Math.round((gross * discountPercent) / 100);
    const net = gross - discount;
    // What an order leaves is the most in the store, and the least on the website, which sells the most.
    const share =
      channel === "Store" ? whole(50, 62) : channel === "App" ? whole(58, 70) : whole(72, 84);
    const unitCost = Math.round((unitPrice * share) / 100);
    const cost = unitCost * quantity;
    const isUnknown = chance(0.004);
    const profit = isUnknown ? null : net - cost;
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const date = day(ordered);
    return {
      ...{ date, channel, category, governorate, quantity, unitPrice, net, profit },
      cells: [
        `R${String(index + 1).padStart(5, "0")}`,
        date,
        chance(0.03) ? "" : day(ordered + whole(1, 6) * 86_400_000),
        name,
        `c${index}@example.com`,
        pick(["Home", "Work"]),
        governorate,
        pick(cities),
        channel === "Store" ? `${governorate} 1` : "",
        channel,
        category,
        product,
        pick(["Nile", "Lotus", "Delta"]),
        `${category.slice(0, 2).toUpperCase()}-${whole(100, 999)}`,
        String(quantity),
        money(unitPrice),
        money(gross),
        String(discountPercent),
        money(discount),
        money(net),
        money(unitCost),
        money(cost),
        profit === null ? "" : money(profit),
        pick(["Cash", "Card", "Wallet"]),
        pick(["Delivered", "Delivered", "Delivered", "Shipped", "Cancelled"]),
        chance(0.06) ? "true" : "false",
        chance(0.3) ? "" : String(whole(1, 5)),
      ],
    };
  });
}

export const csvOf = (columns: readonly string[], rows: readonly (readonly string[])[]) =>
  [columns, ...rows]
    .map((row) =>
      row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(","),
    )
    .join("\r\n");

/** Sums by group, the highest first, as decimal text. Records without the value are left out. */
export function totals(
  orders: readonly Order[],
  groupOf: (order: Order) => string,
  valueOf: (order: Order) => number | null,
): [group: string, total: string][] {
  const sums = new Map<string, number>();
  for (const order of orders) {
    sums.set(groupOf(order), (sums.get(groupOf(order)) ?? 0) + (valueOf(order) ?? 0));
  }
  return [...sums].sort((a, b) => b[1] - a[1]).map(([group, sum]) => [group, money(sum)]);
}
export { money };
