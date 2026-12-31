import type { Cell } from "./dataset.js";
import { toDecimal, toText, type Decimal } from "./decimal.js";

/*
 * What the cells of a column mean. The type comes from the values, never from what the column seems to be about.
 * Only a unit in brackets after a name is used, such as "(EGP)" or "(%)". A cell that does not fit the
 * others is kept and counted as a conflict, and a column that can be read in two ways says so.
 */

export type FieldType = "number" | "money" | "percent" | "date" | "boolean" | "category" | "text";

/** What a person has confirmed. It decides, also where the values suggest something else. */
export type Interpretation =
  /** `adds`: a total says something, as with hours, and not only an average, as with grades. */
  | { type: "number"; decimal?: DecimalMark; adds?: boolean | undefined }
  | { type: "percent"; decimal?: DecimalMark }
  | { type: "money"; currency?: string; decimal?: DecimalMark }
  | { type: "date"; order: DateOrder }
  /** Also for numbers that are only names, such as the number of an invoice. */
  | { type: "text" };

type DecimalMark = "point" | "comma";
type DateOrder = "day_first" | "month_first";

/** A question that the values leave open. */
export interface Ambiguity {
  kind:
    "date_order" | "decimal_mark" | "quantity_or_identifier" | "currency_symbol" | "time_of_day";
  options: readonly string[];
  /** What is used until someone confirms it. Null means that calculations have to wait. */
  assumed: string | null;
}

export type Reading =
  | { state: "missing" }
  /** Has a value that does not fit the type of the column. */
  | { state: "invalid" }
  /** Has a value, but it can be read in two ways. */
  | { state: "unclear" }
  | { state: "amount"; amount: Decimal; currency: string | null }
  | { state: "day"; day: string }
  | { state: "flag"; flag: boolean }
  /** `key` is the same for texts that differ only in case or spaces. */
  | { state: "text"; key: string };

export interface Column {
  type: FieldType;
  readings: readonly Reading[];
  ambiguities: readonly Ambiguity[];
}

export const isPresent = ({ state }: Reading) => state !== "missing" && state !== "invalid";

/** This part of the values has to fit a type. The rest are conflicts. */
const FITTING_SHARE = 0.8;
/** A text with few different values is a category, and only then are its values listed. */
const CATEGORY = { values: 20, length: 60 } as const;

const MISSING = /^(?:|-|—|n\/a|#n\/a|null)$/i;
const isMissing = (cell: Cell) =>
  cell === null || (typeof cell === "string" && MISSING.test(cell.trim()));

export const keyOf = (text: string) =>
  text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

/** Finding out what a column means looks at each cell several times, and many cells are alike. Each is parsed once. */
function parsedOnce<How, Found>(parse: (cell: Cell, how: How) => Found) {
  const known = new Map<How, Map<Cell, Found>>();
  return (cell: Cell, how: How): Found => {
    const cells = known.get(how) ?? new Map<Cell, Found>();
    known.set(how, cells);
    const before = cells.get(cell);
    if (before !== undefined) return before;
    const found = parse(cell, how);
    cells.set(cell, found);
    return found;
  };
}

export function readColumn(
  name: string,
  cells: readonly Cell[],
  confirmed?: Interpretation,
): Column {
  const dayOf = parsedOnce(parseDay);
  const amountOf = parsedOnce(parseAmount);
  const present = cells.filter((cell) => !isMissing(cell));
  const enough = (count: number) => present.length > 0 && count >= present.length * FITTING_SHARE;
  const read = (
    type: FieldType,
    reader: (cell: Cell) => Reading | null,
    open: Ambiguity[] = [],
  ) => ({
    type,
    readings: cells.map((cell): Reading =>
      isMissing(cell) ? { state: "missing" } : (reader(cell) ?? { state: "invalid" }),
    ),
    ambiguities: open,
  });
  const asText = () => {
    const keys = new Set(present.map((cell) => keyOf(String(cell))));
    const isCategory =
      keys.size > 0 &&
      keys.size <= CATEGORY.values &&
      keys.size * 2 <= present.length &&
      present.every((cell) => String(cell).length <= CATEGORY.length);
    return read(isCategory ? "category" : "text", (cell) => ({
      state: "text",
      key: keyOf(String(cell)),
    }));
  };

  if (confirmed?.type === "text") return asText();
  if (confirmed?.type === "date") {
    return read("date", (cell) => dayOf(cell, confirmed.order), timeOfDay(present));
  }
  if (!confirmed) {
    if (enough(present.filter((cell) => flagOf(cell) !== null).length)) {
      return read("boolean", (cell) => {
        const flag = flagOf(cell);
        return flag === null ? null : { state: "flag", flag };
      });
    }
    const dates = present.filter((cell) => dayOf(cell, "day_first") ?? dayOf(cell, "month_first"));
    if (enough(dates.length)) return readDates(dates);
  }

  const amountsIn = (one: DecimalMark) => present.flatMap((cell) => amountOf(cell, one) ?? []);
  const inPoints = amountsIn("point");
  const inCommas = amountsIn("comma");
  const mark =
    confirmed?.decimal ?? (inCommas.length > inPoints.length ? ("comma" as const) : "point");
  const amounts = mark === "point" ? inPoints : inCommas;
  if (!confirmed && !enough(amounts.length)) return asText();

  const unit = /[([]\s*([A-Z]{3}|%)\s*[)\]]\s*$/.exec(name)?.[1];
  const percents = amounts.filter(({ isPercent }) => isPercent).length;
  const type =
    confirmed?.type ??
    (unit === "%" || percents * 2 > amounts.length
      ? "percent"
      : (unit && CURRENCIES.has(unit)) || amounts.some(({ currency }) => currency)
        ? "money"
        : "number");
  const given = confirmed?.type === "money" ? confirmed.currency : undefined;
  // What is no code cannot be a unit, also if it was stored as one.
  const common =
    (given && isCurrencyCode(given) ? given : null) ??
    (unit && unit !== "%" && CURRENCIES.has(unit) ? unit : null);
  const allowsPlainPercent = unit === "%" || confirmed?.type === "percent";

  const open: Ambiguity[] = [];
  if (
    !confirmed?.decimal &&
    inPoints.length === inCommas.length &&
    inPoints.some(({ amount }, index) => {
      const other = inCommas[index];
      return other && toText(amount) !== toText(other.amount);
    })
  ) {
    open.push({ kind: "decimal_mark", options: ["point", "comma"], assumed: "point" });
  }
  const symbols = [
    ...new Set(
      amounts.flatMap(({ currency }) => (currency && !CURRENCIES.has(currency) ? [currency] : [])),
    ),
  ];
  // The confirmed currency, or the one in the name, settles only a symbol that can mean it.
  if (type === "money" && symbols.some((symbol) => !common || !canMean(symbol, common))) {
    const options = [...CURRENCIES].filter((code) => symbols.every((one) => canMean(one, code)));
    open.push({ kind: "currency_symbol", options, assumed: null });
  }
  if (!confirmed && type === "number" && mayIdentify(amounts.map(({ amount }) => amount))) {
    open.push({
      kind: "quantity_or_identifier",
      options: ["quantity", "identifier"],
      assumed: null,
    });
  }
  return read(
    type,
    (cell) => {
      const found = amountOf(cell, mark);
      if (!found) return null;
      const { amount, currency, isPercent } = found;
      const fits =
        type === "percent"
          ? !currency && (isPercent || allowsPlainPercent)
          : !isPercent && (type === "money" || !currency);
      if (!fits) return null;
      // A symbol that several currencies share means the confirmed one, if it can. Another code stays what it is.
      const isSettled = currency !== null && !(common && canMean(currency, common));
      return {
        state: "amount",
        amount,
        currency: type === "money" ? (isSettled ? currency : common) : null,
      };
    },
    open,
  );

  function readDates(dates: readonly Cell[]): Column {
    const isOnly = (order: DateOrder, other: DateOrder) =>
      dates.some((cell) => dayOf(cell, order) && !dayOf(cell, other));
    const dayFirst = isOnly("day_first", "month_first");
    const monthFirst = isOnly("month_first", "day_first");
    const differs = (cell: Cell) =>
      JSON.stringify(dayOf(cell, "day_first")) !== JSON.stringify(dayOf(cell, "month_first"));
    if (dayFirst === monthFirst && dates.some(differs)) {
      const open: Ambiguity = {
        kind: "date_order",
        options: ["day_first", "month_first"],
        assumed: null,
      };
      return read(
        "date",
        (cell) => (differs(cell) ? { state: "unclear" } : dayOf(cell, "day_first")),
        [open, ...timeOfDay(present)],
      );
    }
    const order = monthFirst ? "month_first" : "day_first";
    return read("date", (cell) => dayOf(cell, order), timeOfDay(present));
  }
}

function flagOf(cell: Cell): boolean | null {
  if (typeof cell === "boolean") return cell;
  if (typeof cell !== "string") return null;
  const text = cell.trim().toLowerCase();
  return text === "true" ? true : text === "false" ? false : null;
}

const YEAR_FIRST = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})([T ]\d{1,2}:\d{2}.{0,24})?$/;
const YEAR_LAST = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/;

/** The calendar day as it is written. A time or a time zone does not move it. */
function parseDay(cell: Cell, order: DateOrder): Extract<Reading, { state: "day" }> | null {
  if (typeof cell !== "string") return null;
  const text = latinDigits(cell.trim());
  const yearFirst = YEAR_FIRST.exec(text);
  const yearLast = YEAR_LAST.exec(text);
  const day = yearFirst
    ? calendarDay(yearFirst[1], yearFirst[3], yearFirst[4])
    : yearLast
      ? order === "day_first"
        ? calendarDay(yearLast[4], yearLast[3], yearLast[1])
        : calendarDay(yearLast[4], yearLast[1], yearLast[3])
      : null;
  return day ? { state: "day", day } : null;
}

/** "2026-02-30" is no day. */
function calendarDay(year = "", month = "", day = ""): string | null {
  const text = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
}

/** For values in plans, which have one form only. */
export const isDay = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) &&
  calendarDay(text.slice(0, 4), text.slice(5, 7), text.slice(8)) === text;

const timeOfDay = (cells: readonly Cell[]): Ambiguity[] =>
  cells.some((cell) => typeof cell === "string" && YEAR_FIRST.exec(cell.trim())?.[5])
    ? [{ kind: "time_of_day", options: ["written_day"], assumed: "written_day" }]
    : [];

const CURRENCIES = new Set(Intl.supportedValuesOf("currency"));
export const isCurrencyCode = (text: string) => CURRENCIES.has(text);
/** Symbols of one currency only. "$" and "£" belong to several, so they stay symbols. */
const SYMBOLS: readonly (readonly [string, string])[] = [
  ["US$", "USD"],
  ["E£", "EGP"],
  ["ج.م.", "EGP"],
  ["ج.م", "EGP"],
  ["د.إ", "AED"],
  ["ر.س", "SAR"],
  ["€", "EUR"],
  ["₹", "INR"],
  ["$", "$"],
  ["£", "£"],
];

/** The currencies that are written with a symbol, such as USD and CAD with "$", and GBP and EGP with "£". */
const MEANINGS = new Map(
  SYMBOLS.filter(([symbol, currency]) => symbol === currency).map(([symbol]) => [
    symbol,
    [...CURRENCIES].filter((currency) =>
      new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
        .formatToParts(0)
        .some(({ type, value }) => type === "currency" && value.includes(symbol)),
    ),
  ]),
);
/** Whether a currency is written with this symbol, which others use as well. */
export const canMean = (symbol: string, code: string) =>
  MEANINGS.get(symbol)?.includes(code) ?? false;

interface Amount {
  amount: Decimal;
  currency: string | null;
  isPercent: boolean;
}

const latinDigits = (text: string) =>
  text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/٪/g, "%");

const PLAIN = {
  point: /^(?:\d+(?:\.\d+)?|\.\d+|\d{1,3}(?:,\d{3})+(?:\.\d+)?)$/,
  comma: /^(?:\d+(?:,\d+)?|\d{1,3}(?:\.\d{3})+(?:,\d+)?)$/,
};

/** Reads "-1,200.50", "(300)", "EGP 1,200", "12%" and Arabic digits. */
function parseAmount(cell: Cell, mark: DecimalMark): Amount | null {
  if (typeof cell === "number") {
    const amount = toDecimal(String(cell));
    return amount && { amount, currency: null, isPercent: false };
  }
  if (typeof cell !== "string" || cell.length > 60) return null;
  let rest = latinDigits(cell.trim())
    .replace(/−/g, "-")
    .replace(/[\u00a0\u202f]/g, " ");
  let signs = "";
  const takeSign = () => {
    const bracketed = /^\((.*)\)$/.exec(rest)?.[1];
    const sign = bracketed === undefined ? /^[+-]/.exec(rest)?.[0] : "-";
    if (!sign) return;
    signs += sign;
    rest = (bracketed ?? rest.slice(1)).trim();
  };
  takeSign();
  const isPercent = rest.endsWith("%");
  if (isPercent) rest = rest.slice(0, -1).trim();
  const [currency, without] = takeCurrency(rest);
  rest = without;
  if (currency) takeSign();
  // A plus belongs to a change or to a phone number.
  if (signs.length > 1 || (signs === "+" && !isPercent) || (isPercent && currency)) return null;
  // Not amounts: "007", and long rows of digits such as the number of an account.
  if (!PLAIN[mark].test(rest) || /^0\d/.test(rest) || /^\d{12,}$/.test(rest)) return null;
  const plain =
    mark === "point" ? rest.replace(/,/g, "") : rest.replace(/\./g, "").replace(",", ".");
  const amount = toDecimal(
    `${signs === "-" ? "-" : ""}${plain.startsWith(".") ? "0" : ""}${plain}`,
  );
  return amount && { amount, currency, isPercent };
}

function takeCurrency(text: string): [string | null, string] {
  for (const [symbol, currency] of SYMBOLS) {
    if (text.startsWith(symbol)) return [currency, text.slice(symbol.length).trim()];
    if (text.endsWith(symbol)) return [currency, text.slice(0, -symbol.length).trim()];
  }
  const code = /^([A-Z]{3})(?![A-Za-z])|(?<![A-Za-z])([A-Z]{3})$/.exec(text);
  const currency = code?.[1] ?? code?.[2];
  return currency && CURRENCIES.has(currency)
    ? [currency, text.replace(currency, "").trim()]
    : [null, text];
}

/** Numbers that follow each other, or that could all be years, may be names that nobody wants to add up. */
function mayIdentify(amounts: readonly Decimal[]): boolean {
  if (amounts.length < 3) return false;
  const whole = amounts.map((amount) => toText(amount));
  if (!whole.every((text) => /^\d{1,11}$/.test(text))) return false;
  const numbers = whole.map(Number).sort((one, other) => one - other);
  return (
    numbers.every((number) => number >= 1900 && number <= 2100) ||
    numbers.every((number, index) => index === 0 || number === (numbers[index - 1] ?? 0) + 1)
  );
}
