import { describe, expect, it } from "vitest";
import type { Dataset } from "../../src/modules/datasets/dataset.js";
import { profileFor } from "../../src/modules/datasets/engine.js";
import { discoverWithProfile } from "../../src/modules/datasets/discovery.js";
import { open } from "./examples.js";

/* Which amounts say nothing when they are added up. The records show it, whatever the columns are called and whatever is sold. */

const ROWS = 24;
type Column = (index: number) => string | number;
const tableOf = (
  columns: Record<string, Column>,
  interpretations?: Dataset["interpretations"],
): Dataset => ({
  ...{ id: "made-up", tenantId: "t1", version: 1, columns: Object.keys(columns) },
  rows: Array.from({ length: ROWS }, (_, index) =>
    Object.values(columns).map((cell) => cell(index)),
  ),
  ...(interpretations && { interpretations }),
});
const unaddedIn = (dataset: Dataset) =>
  Object.fromEntries(
    profileFor(open(dataset)).fields.flatMap(({ name, unadded }) =>
      unadded ? [[name, unadded.whole]] : [],
    ),
  );

const pieces: Column = (index) => 2 + (index % 7);
const price = (index: number) => 10 + ((index * 13) % 9) * 2.5;
const egp = (amount: number) => `EGP ${amount.toFixed(2)}`;
const isNumber = { type: "number" as const };

describe("a price", () => {
  it.each([
    ["Zorp", "Qty", "Blip"],
    ["سعر", "الكمية", "المدفوع"],
    ["Price", "Nights", "Bill"],
  ])("is known by the other columns, whatever they are called: %s", (one, count, whole) => {
    const dataset = tableOf(
      {
        [one]: (index) => egp(price(index)),
        [count]: pieces,
        [whole]: (index) => egp(price(index) * Number(pieces(index))),
      },
      { [count]: isNumber },
    );
    expect(unaddedIn(dataset)).toEqual({ [one]: whole });
  });

  it("is still one if some totals are wrong or have a discount", () => {
    const dataset = tableOf(
      {
        Rate: (index) => egp(price(index)),
        Hours: pieces,
        Fee: (index) => egp(price(index) * Number(pieces(index)) - (index === 3 ? 5 : 0)),
      },
      { Hours: isNumber },
    );
    expect(unaddedIn(dataset)).toEqual({ Rate: "Fee" });
  });

  it.each(["Unit cost (EGP)", "Fee per hour (EGP)", "متوسط السعر (EGP)", "سعر الوحدة (EGP)"])(
    "is known by a word for one of many, if nothing else shows it: %s",
    (name) => {
      expect(unaddedIn(tableOf({ [name]: price, Note: (index) => `n${index}` }))).toEqual({
        [name]: null,
      });
    },
  );
});

describe("an amount that adds up", () => {
  it.each(["Fee (EGP)", "Community support (EGP)", "Expert fees (EGP)", "المصاريف (EGP)"])(
    "is left alone: %s",
    (name) => {
      const dataset = tableOf({ [name]: price, Days: pieces }, { Days: isNumber });
      expect(unaddedIn(dataset)).toEqual({});
    },
  );

  it("is left alone where each record is about one piece, which shows nothing", () => {
    const dataset = tableOf(
      {
        Ticket: (index) => egp(price(index)),
        Seats: () => 1,
        Paid: (index) => egp(price(index)),
      },
      { Seats: isNumber },
    );
    expect(unaddedIn(dataset)).toEqual({});
  });
});

it("the first look at a table has no sum of prices", () => {
  const dataset = tableOf(
    {
      Kind: (index) => (index % 2 ? "Paper" : "Ink"),
      Price: (index) => egp(price(index)),
      Pieces: pieces,
      Paid: (index) => egp(price(index) * Number(pieces(index))),
    },
    { Pieces: isNumber },
  );
  const { discovery } = discoverWithProfile(open(dataset));
  const plans = JSON.stringify(discovery);
  expect(plans).toContain('"op":"sum","field":"Paid"');
  expect(plans).not.toContain('"op":"sum","field":"Price"');
});
