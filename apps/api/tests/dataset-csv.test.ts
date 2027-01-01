import { describe, expect, test } from "vitest";
import { IMPORT_LIMITS } from "@myside/contracts";
import { isFormula, readCsv, type CsvTable } from "../src/modules/dataset-api/csv.js";

const bytes = (text: string) => new TextEncoder().encode(text);
const read = (text: string) => readCsv(bytes(text));
const table = (text: string): CsvTable => {
  const result = read(text);
  if ("status" in result) throw new Error(result.reason);
  return result;
};
const names = (text: string) => table(text).columns.map(({ name }) => name);

describe("cells", () => {
  test("quotes, delimiters, quotes inside quotes and line breaks are part of the text", () => {
    const { rows } = table('Name,Note\r\n"Ali, Omar","He said ""yes""\nthen left"\r\nMona,\r\n');
    expect(rows).toEqual([
      ["Ali, Omar", 'He said "yes"\nthen left'],
      ["Mona", null],
    ]);
  });

  test("semicolons, tabs and every kind of line end are understood", () => {
    expect(table("a;b\n1,5;2\n").rows).toEqual([["1,5", "2"]]);
    expect(table("a\tb\r1\t2").rows).toEqual([["1", "2"]]);
    expect(names('"a;b;c",d\n1,2')).toEqual(["a;b;c", "d"]);
  });

  test("Arabic text survives, with and without a byte order mark", () => {
    expect(table("\ufeffالمنطقة,السعر\nالمعادي,٥٠٠٠\n")).toMatchObject({
      columns: [{ name: "المنطقة" }, { name: "السعر" }],
      rows: [["المعادي", "٥٠٠٠"]],
    });
  });

  test("numbers and formulas stay exactly the text that they were", () => {
    const cells = ["0.10", "=1+1", "12345678901234567890.123", "007", "'; DROP TABLE users; --"];
    expect(table(`a\n${cells.join("\n")}`).rows).toEqual(cells.map((cell) => [cell]));
  });

  test("empty lines are skipped, and an empty last cell is not", () => {
    expect(table("a,b\n\n1,\n , \n2,3").rows).toEqual([
      ["1", null],
      ["2", "3"],
    ]);
    expect(table("a,b\n1,").rows).toEqual([["1", null]]);
  });
});

describe("names of columns", () => {
  test("empty and repeated names get one of their own, and real ones keep theirs", () => {
    expect(table("Name,,name,Column 2,Name\n1,2,3,4,5").columns).toEqual([
      { name: "Name", renamed: null },
      { name: "Column 3", renamed: "empty" },
      { name: "name (2)", renamed: "duplicate" },
      { name: "Column 2", renamed: null },
      { name: "Name (3)", renamed: "duplicate" },
    ]);
  });

  test("invisible letters are removed, and long names are shortened", () => {
    expect(names("Pri\u200bce\u202e,b\n1,2")[0]).toBe("Pri ce");
    const [long] = table(`${"x".repeat(150)},b\n1,2`).columns;
    expect(long).toEqual({ name: "x".repeat(100), renamed: "shortened" });
  });
});

describe("refusals", () => {
  test.each([
    ["not_utf8", new Uint8Array([0x61, 0x0a, 0xc7, 0xe1])],
    ["not_csv", bytes("PK\u0003\u0004workbook")],
    ["not_csv", bytes("a\0b\n1")],
    ["no_records", bytes("")],
    ["no_records", bytes("only,a,header\n")],
    ["too_many_columns", bytes(`${"a,".repeat(IMPORT_LIMITS.columns)}a\n1`)],
    ["too_many_rows", bytes(`a\n${"1\n".repeat(IMPORT_LIMITS.rows + 1)}`)],
    ["cell_too_long", bytes(`a\n${"x".repeat(IMPORT_LIMITS.cellLength + 1)}`)],
  ])("%s", (reason, file) => {
    expect(readCsv(file)).toMatchObject({ status: "refused", reason });
  });

  test("a line that cannot be read for certain is named", () => {
    expect(read('a,b\n1,2\n"x\ny",3\n4,5,6')).toEqual({
      status: "refused",
      reason: "uneven_row",
      line: 5,
    });
    expect(read('a,b\n1,"never closed\n2,3')).toMatchObject({ reason: "open_quote", line: 2 });
    expect(read('a,b\n"x"y,2')).toMatchObject({ reason: "open_quote", line: 2 });
  });

  test("the limits themselves are allowed", () => {
    expect(table(`a\n${"1\n".repeat(IMPORT_LIMITS.rows)}`).rows).toHaveLength(IMPORT_LIMITS.rows);
    const wide = Array.from({ length: IMPORT_LIMITS.columns }, (_, index) => `c${index}`).join(",");
    expect(names(`${wide}\n${wide}`)).toHaveLength(IMPORT_LIMITS.columns);
  });
});

test("only what a spreadsheet would run counts as a formula", () => {
  for (const cell of ["=SUM(A1)", "@cmd", "+cmd|' /C calc'!A0", "-cmd"]) {
    expect(isFormula(cell), cell).toBe(true);
  }
  for (const cell of ["-5", "+20 100", "-.5", "a=b", "-", "(5)"]) {
    expect(isFormula(cell), cell).toBe(false);
  }
});
