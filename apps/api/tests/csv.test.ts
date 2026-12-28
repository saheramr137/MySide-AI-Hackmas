import { describe, expect, test } from "vitest";
import { readCsv, writeCsv, type CsvTable } from "../src/infrastructure/csv.js";

const LIMITS = { rows: 20, columns: 6, cellLength: 50 };
const bytes = (text: string) => new TextEncoder().encode(text);
const read = (text: string) => readCsv(bytes(text), LIMITS);
const table = (text: string): CsvTable => {
  const result = read(text);
  if ("refused" in result) throw new Error(result.refused);
  return result;
};
const cells = (text: string) => table(text).rows.map((row) => row.cells);

describe("reading", () => {
  test("quotes, delimiters, quotes inside quotes and line breaks are part of the text", () => {
    expect(cells('Name,Note\r\n"Ali, Omar","He said ""yes""\nthen left"\r\nMona,\r\n')).toEqual([
      ["Ali, Omar", 'He said "yes"\nthen left'],
      ["Mona", ""],
    ]);
  });

  test("semicolons, tabs and every kind of line end are understood", () => {
    expect(cells("a;b\n1,5;2\n")).toEqual([["1,5", "2"]]);
    expect(cells("a\tb\r1\t2")).toEqual([["1", "2"]]);
    expect(table('"a;b;c",d\n1,2').header).toEqual(["a;b;c", "d"]);
  });

  test("Arabic text survives, with and without a byte order mark", () => {
    for (const mark of ["", "\ufeff"]) {
      const { header, rows } = table(`${mark}المنطقة,السعر\nالمعادي,٥٠٠٠\n`);
      expect([header, rows[0]?.cells]).toEqual([
        ["المنطقة", "السعر"],
        ["المعادي", "٥٠٠٠"],
      ]);
    }
  });

  test("numbers and formulas stay exactly the text that they were", () => {
    const values = ["0.10", "=1+1", "12345678901234567890.123", "007", "'; DROP TABLE users; --"];
    expect(cells(`a\n${values.join("\n")}`)).toEqual(values.map((value) => [value]));
  });

  test("empty lines are skipped, an empty last cell is not, and lines keep their numbers", () => {
    expect(table('a,b\n\n1,\n , \n"x\ny",3\n2,3').rows).toEqual([
      { line: 3, cells: ["1", ""] },
      { line: 5, cells: ["x\ny", "3"] },
      { line: 7, cells: ["2", "3"] },
    ]);
    expect(cells("a,b\n1,")).toEqual([["1", ""]]);
  });
});

describe("refusing", () => {
  test.each([
    ["not_utf8", new Uint8Array([0x61, 0x0a, 0xc7, 0xe1])],
    ["not_csv", bytes("PK\u0003\u0004workbook")],
    ["not_csv", bytes("a\0b\n1")],
    ["no_records", bytes("")],
    ["no_records", bytes("only,a,header\n")],
    ["too_many_columns", bytes("a,b,c,d,e,f,g\n1,2,3,4,5,6,7")],
    ["too_many_rows", bytes(`a\n${"1\n".repeat(21)}`)],
    ["cell_too_long", bytes(`a\n${"x".repeat(51)}`)],
  ])("%s", (refused, file) => {
    expect(readCsv(file, LIMITS)).toMatchObject({ refused });
  });

  test("a line that cannot be read for certain is named", () => {
    expect(read('a,b\n1,2\n"x\ny",3\n4,5,6')).toEqual({ refused: "uneven_row", line: 5 });
    expect(read('a,b\n1,"never closed\n2,3')).toEqual({ refused: "open_quote", line: 2 });
    expect(read('a,b\n"x"y,2')).toEqual({ refused: "open_quote", line: 2 });
  });

  test("the limits themselves are allowed", () => {
    expect(cells(`a\n${"1\n".repeat(20)}`)).toHaveLength(20);
    expect(cells(`a,b,c,d,e,f\n1,2,3,4,5,${"x".repeat(50)}`)).toHaveLength(1);
  });
});

describe("writing", () => {
  test("what is written can be read again, with every character", () => {
    const rows = [
      ["name", "count"],
      ["Ali, Omar", 3],
      ['He said "yes"\r\nthen left', 0],
      ["منى", 12],
    ];
    const file = writeCsv(rows);
    expect([...file.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const back = readCsv(file, LIMITS);
    expect("rows" in back && [back.header, ...back.rows.map((row) => row.cells)]).toEqual(
      rows.map((row) => row.map(String)),
    );
  });

  test("text that a spreadsheet would run is only text, and numbers stay numbers", () => {
    const risky = ["=1+1", "+1", "-1", "@cmd", " =1+1", "\t=1", "＝1+1", '=HYPERLINK("x")'];
    const [, ...lines] = new TextDecoder()
      .decode(writeCsv([["h"], ...risky.map((text) => [text]), [-5]]))
      .split("\r\n");
    for (const [index, text] of risky.entries()) {
      expect(lines[index]?.replace(/^"/, ""), text).toMatch(/^'/);
    }
    expect(lines[risky.length]).toBe("-5");
  });
});
