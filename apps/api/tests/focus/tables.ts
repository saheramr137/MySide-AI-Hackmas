import type { Cell, Dataset } from "../../src/modules/datasets/dataset.js";
import type { Access } from "../../src/modules/datasets/engine.js";
import { open } from "../datasets/examples.js";

/* Made-up tables from unrelated kinds of work, small enough to add up by hand. */

const table = (id: string, columns: string[], rows: Cell[][], more: Partial<Dataset> = {}) =>
  open({ id, tenantId: "t1", version: 1, columns, rows, ...more });

/** November: Blue 300, Green 200, Red 100. December: Blue 120, Green 260, Red 100. In both 30 of each 100 are kept by Blue, and 10 by the others. */
export const studio: Access = table(
  "studio",
  ["Day", "Room", "Coach", "Income (EGP)", "Profit (EGP)"],
  [
    ["2026-11-02", "Blue", "Mona", "EGP 200", "EGP 60"],
    ["2026-11-10", "Blue", "Karim", "EGP 100", "EGP 30"],
    ["2026-11-12", "Green", "Mona", "EGP 200", "EGP 20"],
    ["2026-11-30", "Red", "Karim", "EGP 100", "EGP 10"],
    ["2026-12-01", "Blue", "Mona", "EGP 120", "EGP 36"],
    ["2026-12-05", "Green", "Mona", "EGP 60", "EGP 6"],
    ["2026-12-15", "Green", "Karim", "EGP 200", "EGP 20"],
    ["2026-12-31", "Red", "Karim", "EGP 100", "EGP 10"],
  ],
);

export const clinic: Access = table(
  "clinic",
  ["Seen", "Department", "Nurse", "Fee (USD)", "Waited (min)", "Insured"],
  Array.from({ length: 12 }, (_, index): Cell[] => [
    `2026-${index < 6 ? "11" : "12"}-${String((index % 6) * 4 + 2).padStart(2, "0")}`,
    ["Eye", "Heart", "Bones"][index % 3] ?? "",
    ["Huda", "Sami"][index % 2] ?? "",
    `USD ${100 + index * 10}`,
    10 + index,
    index % 2 === 0 ? "yes" : "no",
  ]),
  { interpretations: { "Waited (min)": { type: "number", adds: false } } },
);

/** Two columns share a word, and no column is an amount of money. */
export const lab: Access = table(
  "lab",
  ["Sampled on", "Site", "Net weight", "Gross weight", "Purity"],
  Array.from({ length: 9 }, (_, index): Cell[] => [
    `2026-12-0${index + 1}`,
    ["North", "South", "East"][index % 3] ?? "",
    10 + index * 1.5,
    12 + index * 1.5,
    `${90 + index}%`,
  ]),
  {
    interpretations: {
      "Net weight": { type: "number", adds: true },
      "Gross weight": { type: "number", adds: true },
    },
  },
);

/** Without any day. */
export const plants: Access = table(
  "plants",
  ["Plant", "Bed", "Sold for"],
  Array.from({ length: 8 }, (_, index): Cell[] => [
    `Plant ${index + 1}`,
    ["Shade", "Sun", "Pond", "Wall"][index % 4] ?? "",
    `EUR ${5 + index}`,
  ]),
);

/** The only amount has a name that says nothing, and the others are in Arabic. */
export const expenses: Access = table(
  "expenses",
  ["Paid on", "Amount", "الفئة", "الخصم"],
  Array.from({ length: 8 }, (_, index): Cell[] => [
    `2026-12-0${index + 1}`,
    `EGP ${100 + index}`,
    ["أكل", "سفر", "بيت"][index % 3] ?? "",
    `EGP ${10 + index}`,
  ]),
);

/** Nothing in it can be added up. */
export const people: Access = table(
  "people",
  ["Applied", "Stage"],
  Array.from({ length: 9 }, (_, index): Cell[] => [
    `2026-12-0${index + 1}`,
    ["New", "Interview", "Offer"][index % 3] ?? "",
  ]),
);
