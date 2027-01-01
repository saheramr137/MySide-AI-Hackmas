/*
 * The same phrases in the words of other work. How much fits in a batch is said of trays and ovens by some people, and of boxes
 * and machines by others, and has to be understood the same way.
 */

type Words = readonly (readonly [from: string, to: string])[];

/** Longer words first, because Arabic joins an article or a preposition to the noun. */
const BATCHES: Words = [
  ...([
    ["trays", "batches"],
    ["tray", "batch"],
    ["ovens", "machines"],
    ["oven", "machine"],
  ] as const),
  ...([
    ["cookies", "units"],
    ["seneya", "dof3a"],
    ["sawany", "dof3at"],
    ["forn", "makana"],
  ] as const),
  ...([
    ["صوانيك", "دفعاتك"],
    ["صواني", "دفعات"],
    ["صينية", "دفعة"],
    ["صنية", "دفعة"],
  ] as const),
  ...([
    ["فرني", "مكنتي"],
    ["فرنك", "مكنتك"],
    ["فرن", "مكنة"],
    ["كوكيز", "وحدة"],
  ] as const),
];
/** With a noun that the code does not know. */
const BOXES: Words = [
  ...([
    ["trays", "boxes"],
    ["tray", "box"],
    ["ovens", "machines"],
    ["oven", "machine"],
  ] as const),
  ...([
    ["cookies", "parcels"],
    ["seneya", "karton"],
    ["sawany", "karateen"],
    ["forn", "makina"],
  ] as const),
  ...([
    ["صواني", "صناديق"],
    ["صينية", "علبة"],
    ["صنية", "علبة"],
  ] as const),
  ...([
    ["فرني", "ماكينتي"],
    ["فرنك", "ماكينتك"],
    ["فرن", "ماكينة"],
    ["كوكيز", "قطعة"],
  ] as const),
];

const say = (text: string, words: Words) =>
  words.reduce(
    (said, [from, to]) =>
      said.replace(new RegExp(from, "gi"), (found) =>
        /^[A-Z]/.test(found) ? to.charAt(0).toUpperCase() + to.slice(1) : to,
      ),
    text,
  );

/** Each row as it is, and then with its first text in the other words. */
export function inOtherWords<Row extends string | [string, ...unknown[]]>(rows: Row[]): Row[] {
  const said = [BATCHES, BOXES].flatMap((words) =>
    rows.map((row) =>
      typeof row === "string" ? say(row, words) : [say(row[0], words), ...row.slice(1)],
    ),
  ) as Row[];
  const textOf = (row: Row) => (typeof row === "string" ? row : row[0]);
  const known = new Set(rows.map(textOf));
  return [...rows, ...said.filter((row) => !known.has(textOf(row)))];
}
