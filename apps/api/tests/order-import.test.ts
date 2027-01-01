import { ORDER_IMPORT_LIMITS, type Order } from "@myside/contracts";
import { describe, expect, test } from "vitest";
import { idsFor, judge, numberOf, readOrderFile } from "../src/modules/orders/import.js";
import { reportFile, reportRows } from "../src/modules/orders/report.js";

const HEADER = "order_id,customer,quantity,pickup_time";
const read = (text: string) => readOrderFile(new TextEncoder().encode(text));
const rowsOf = (text: string) => {
  const file = read(text);
  if ("problems" in file) throw new Error(JSON.stringify(file.problems));
  return file.rows;
};
const problemsOf = (text: string) => {
  const file = read(text);
  return "problems" in file ? file.problems : [];
};
const toId = idsFor("org_bakery", ["box", "7001"]);
const judged = (text: string, stored: Order[] = []) => judge(rowsOf(text), stored, toId);

describe("a file with orders", () => {
  test("is read with columns in any order, and names the ones it leaves out", () => {
    expect(
      read(
        "Pickup Time;PRICE;customer;Order-ID;quantity\n9:05;99;عمر;0042;12\n17:30:00;1; Mona ;A 7;1",
      ),
    ).toEqual({
      day: null,
      ignoredColumns: ["PRICE"],
      rows: [
        { line: 2, number: "0042", customer: "عمر", quantity: 12, pickupTime: "09:05" },
        { line: 3, number: "A 7", customer: "Mona", quantity: 1, pickupTime: "17:30" },
      ],
    });
  });

  test("can name its day, which must be the same in every line", () => {
    const file = `${HEADER},pickup_date\n1,A,1,10:00,2026-12-28\n2,B,1,10:00,`;
    expect(read(`${file}2026-12-28`)).toMatchObject({ day: "2026-12-28" });
    expect(problemsOf(`${file}2026-12-29`)).toEqual([
      { line: 3, column: "pickup_date", reason: "different_day" },
    ]);
    expect(problemsOf(`${file}2026-02-30`)).toMatchObject([{ reason: "not_a_date" }]);
    expect(problemsOf(`${file}28/12/2026`)).toMatchObject([{ reason: "not_a_date" }]);
  });

  test.each([
    ["order_id", ",A,1,10:00", "empty"],
    ["order_id", `${"1".repeat(65)},A,1,10:00`, "too_long"],
    ["order_id", "--,A,1,10:00", "unreadable_text"],
    ["customer", "1, ,1,10:00", "empty"],
    ["customer", `1,${"x".repeat(81)},1,10:00`, "too_long"],
    ["customer", "1,A\u202eB,1,10:00", "unreadable_text"],
    ["customer", "1,A\u200bB,1,10:00", "unreadable_text"],
    ["customer", "1,\u200f,1,10:00", "unreadable_text"],
    ["customer", "1,Mon\ufffd,1,10:00", "unreadable_text"],
    ["quantity", "1,A,,10:00", "empty"],
    ["quantity", "1,A,12.5,10:00", "not_a_whole_number"],
    ["quantity", "1,A,1e3,10:00", "not_a_whole_number"],
    ["quantity", '1,A,"1,200",10:00', "not_a_whole_number"],
    ["quantity", "1,A,=2+2,10:00", "not_a_whole_number"],
    ["quantity", "1,A,-4,10:00", "not_a_whole_number"],
    ["quantity", "1,A,١٢,10:00", "not_a_whole_number"],
    ["quantity", "1,A,0,10:00", "out_of_range"],
    ["quantity", "1,A,501,10:00", "out_of_range"],
    ["pickup_time", "1,A,1,", "empty"],
    ["pickup_time", "1,A,1,5:30 PM", "not_a_time"],
    ["pickup_time", "1,A,1,24:00", "not_a_time"],
    ["pickup_time", "1,A,1,10:00:30", "not_a_time"],
    ["pickup_time", "1,A,1,2026-12-28 10:00", "not_a_time"],
  ])("is refused for the %s in '%s'", (column, line, reason) => {
    expect(problemsOf(`${HEADER}\n${line}`)).toEqual([{ line: 2, column, reason }]);
  });

  test("may have the letters and marks that names really have", () => {
    const names = ["منى\u200f", "می\u200cخواهم", "O'Brien-Smith", "José", "李雷"];
    const rows = rowsOf(`${HEADER}\n${names.map((name, i) => `${i},${name},1,10:00`).join("\n")}`);
    expect(rows.map(({ customer }) => customer)).toEqual(names);
    // Written with a separate accent, it is the same name.
    expect(rowsOf(`${HEADER}\n1,Jose\u0301,1,10:00`)[0]?.customer).toBe("José");
  });

  test("reports everything at once, counted beyond what is listed", () => {
    expect(problemsOf(`${HEADER}\n,,x,y`)).toHaveLength(4);
    const file = read(`${HEADER}\n${",A,1,10:00\n".repeat(30)}`);
    expect("problems" in file && [file.problems.length, file.problemCount]).toEqual([20, 30]);
  });

  test("needs every column once, and says what else is wrong with it", () => {
    expect(problemsOf("order_id,customer,Quantity,quantity\n1,A,1,1")).toEqual([
      { line: null, column: "quantity", reason: "repeated_column" },
      { line: null, column: "pickup_time", reason: "missing_column" },
    ]);
    const line = "1,A,1,10:00\n";
    expect(problemsOf(`${HEADER}\n${line.repeat(201)}`)).toMatchObject([
      { reason: "too_many_rows" },
    ]);
    expect(problemsOf("PK\u0003\u0004")).toMatchObject([{ line: null, reason: "not_csv" }]);
  });
});

describe("the ID of an order", () => {
  test("stays the same, and depends on the organization, the service, the folder and the number", () => {
    const ids = [
      toId("42"),
      toId("0042"),
      idsFor("org_other", ["box", "7001"])("42"),
      idsFor("org_bakery", ["box", "7003"])("42"),
      idsFor("org_bakery", ["drive", "7001"])("42"),
      // The parts cannot run into each other.
      idsFor("org_bakery", ["box7001"])("42"),
      idsFor("org_bakerybox", ["7001"])("42"),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    expect(toId("42")).toBe(idsFor("org_bakery", ["box", "7001"])("42"));
    expect(toId("42")).toMatch(/^box-[0-9a-f]{16}-42$/);
    expect(toId("42")).not.toMatch(/bakery|7001/);
  });

  test("leads back to the number of the source, whatever it looks like", () => {
    const imposter = `box-${"0".repeat(16)}-7`;
    for (const number of ["42", "ORD 7/2026", "طلب-٧", imposter]) {
      expect(numberOf(toId(number))).toBe(number);
    }
    expect(numberOf("sarah-001")).toBe("sarah-001");
  });
});

describe("judging against the orders that are here", () => {
  const file = `${HEADER}\n42,Mona,6,18:00\n43,Omar,2,18:30`;
  const mona: Order = {
    ...{ id: toId("42"), customer: "Mona", quantity: 6, completed: 5, pickupTime: "18:00" },
  };

  test("unknown orders are new, with nothing baked", () => {
    expect(judged(file)).toMatchObject({
      ...{ status: "ready", known: 0, repeated: 0 },
      added: [
        { id: toId("42"), completed: 0 },
        { id: toId("43"), completed: 0 },
      ],
    });
  });

  test("the same order is known, whatever has been baked", () => {
    expect(judged(file, [mona])).toMatchObject({ known: 1, added: [{ id: toId("43") }] });
  });

  test("an order with the same number from elsewhere is another order", () => {
    const elsewhere = { ...mona, id: "42", customer: "Someone" };
    expect(judged(file, [elsewhere])).toMatchObject({ status: "ready", known: 0 });
  });

  test("every difference is a conflict, with both values", () => {
    const stored = { ...mona, customer: "Muna", quantity: 7, pickupTime: "18:05" };
    expect(judged(file, [stored])).toEqual({
      status: "conflict",
      conflicts: [
        ["customer", "Muna", "Mona"],
        ["quantity", 7, 6],
        ["pickupTime", "18:05", "18:00"],
      ].map(([field, current, incoming]) => ({
        ...{ number: "42", line: 2, against: "orders", field, current, incoming },
      })),
    });
  });

  test("a line that is there twice counts once, and a different one is a conflict", () => {
    expect(judged(`${file}\n42,Mona,6,18:00`)).toMatchObject({ repeated: 1, known: 0 });
    expect(judged(`${file}\n42,Mona,6,18:00`, [mona])).toMatchObject({ repeated: 1, known: 1 });
    expect(judged(`${file}\n42,Mona,8,18:00`)).toEqual({
      status: "conflict",
      conflicts: [
        {
          ...{ number: "42", line: 4, against: "file" },
          ...{ field: "quantity", current: 6, incoming: 8 },
        },
      ],
    });
  });

  test("there is a limit for all orders together, which only new ones can break", () => {
    const { quantity, totalQuantity } = ORDER_IMPORT_LIMITS;
    const full = Array.from({ length: totalQuantity / quantity }, (_, index) => ({
      ...{ ...mona, id: `full-${index}`, quantity },
    }));
    expect(judged(`${HEADER}\n1,A,1,10:00`, full)).toMatchObject({
      ...{ status: "invalid", problems: [{ reason: "too_many_in_all" }] },
    });
    expect(judged(`${HEADER}\n1,A,500,10:00`, full.slice(1))).toMatchObject({ status: "ready" });
    expect(judged(`${HEADER}\n42,Mona,6,18:00`, [...full, mona])).toMatchObject({
      ...{ status: "ready", added: [], known: 1 },
    });
  });
});

test("the report has every order as its source names it, what is completed and what is left", () => {
  const orders: Order[] = [
    { id: "sarah-001", customer: "Sarah", quantity: 4, completed: 4, pickupTime: "16:55" },
    { id: toId("0042"), customer: "=1+1", quantity: 6, completed: 1, pickupTime: "18:00" },
  ];
  expect(reportRows(orders)[1]).toMatchObject({ number: "0042", completed: 1, left: 5 });
  expect(new TextDecoder().decode(reportFile(orders))).toBe(
    [
      "order_id,customer,quantity,completed,left,pickup_time",
      "sarah-001,Sarah,4,4,0,16:55",
      "0042,'=1+1,6,1,5,18:00",
      "",
    ].join("\r\n"),
  );
});

test.each(["completed", "baked"])(
  "a report can come back as orders, also with the name %s for what is done",
  (done) => {
    // "baked" was the name in reports before. A file in Box keeps it, and only the name differs: every column is where it was.
    const orders: Order[] = [
      { id: toId("0042"), customer: "Mona", quantity: 6, completed: 1, pickupTime: "18:00" },
      { id: toId("0043"), customer: "عمر", quantity: 2, completed: 0, pickupTime: "18:30" },
    ];
    const text = new TextDecoder().decode(reportFile(orders)).replace("completed", done);
    const file = read(text);
    expect(file).toMatchObject({ ignoredColumns: [done, "left"] });
    expect(judged(text, orders)).toMatchObject({ status: "ready", added: [], known: 2 });
    expect(judged(text)).toMatchObject({ status: "ready", added: [{}, {}], known: 0 });
  },
);
