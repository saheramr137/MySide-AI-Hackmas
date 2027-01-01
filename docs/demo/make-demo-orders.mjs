/*
 * Makes `demo-orders.csv`: six months of made-up orders, always the same. No person, customer or business in it is real.
 *   node docs/demo/make-demo-orders.mjs
 */
import { writeFileSync } from "node:fs";
import { stdout } from "node:process";
import { URL } from "node:url";

let state = 20261231;
const random = () => {
  state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
  return state / 2_147_483_648;
};
const pick = (weights) => {
  let left = random() * Object.values(weights).reduce((sum, one) => sum + one, 0);
  for (const [name, weight] of Object.entries(weights)) if ((left -= weight) < 0) return name;
  return Object.keys(weights)[0];
};

// How many orders each way brings in a month, and what is left of them. The website sells much and keeps little.
const MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
const CHANNELS = {
  Website: { orders: [46, 50, 55, 60, 66, 74], margin: 0.11 },
  Store: { orders: [52, 50, 49, 47, 45, 33], margin: 0.27 },
  App: { orders: [18, 22, 27, 33, 40, 52], margin: 0.24 },
  Partners: { orders: [14, 15, 14, 16, 15, 16], margin: 0.17 },
};
const PRODUCTS = { Lamps: 880, Desks: 3900, Chairs: 2040, Shelves: 1340, Rugs: 2600 };
const CITIES = { Cairo: 40, Alexandria: 24, Giza: 18, Mansoura: 10, Aswan: 8 };

const rows = [];
MONTHS.forEach((month, index) => {
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  for (const [channel, { orders, margin }] of Object.entries(CHANNELS)) {
    for (let order = 0; order < orders[index]; order++) {
      const day = 1 + Math.floor(random() * days);
      const product = pick({ Lamps: 30, Desks: 14, Chairs: 24, Shelves: 18, Rugs: 14 });
      const units = 1 + Math.floor(random() * 4);
      const revenue = Math.round(PRODUCTS[product] * units * (0.9 + random() * 0.25));
      const profit = Math.round(revenue * (margin + (random() - 0.5) * 0.08));
      const customer = pick({ New: 42, Returning: 58 });
      const date = `${month}-${String(day).padStart(2, "0")}`;
      rows.push([date, channel, product, pick(CITIES), customer, units, revenue, profit]);
    }
  }
});
// Every month has a record on its last day, as the whole month is over.
rows.sort((one, other) => (one[0] < other[0] ? -1 : one[0] > other[0] ? 1 : 0));
const last = rows.at(-1);
if (last) last[0] = "2026-12-31";
const header = [
  "Order ID",
  "Order Date",
  "Sales Channel",
  "Product",
  "City",
  "Customer",
  "Units",
  "Revenue (EGP)",
  "Profit (EGP)",
];
const lines = rows.map((row, index) =>
  [`D-${String(index + 1).padStart(4, "0")}`, ...row].join(","),
);
writeFileSync(
  new URL("demo-orders.csv", import.meta.url),
  `${[header.join(","), ...lines].join("\n")}\n`,
);
stdout.write(`${rows.length} orders\n`);
