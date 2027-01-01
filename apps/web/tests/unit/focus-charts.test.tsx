import type { CompareView, DatasetAnswer } from "@myside/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HeatMap } from "@/features/datasets/heat-map";
import { chooseVisual } from "@/features/datasets/visual";
import { placed, Waterfall } from "@/features/focus/views/waterfall";
import { I18nProvider } from "@/i18n/i18n";

/* The two pictures of insights: the steps from one total to another, and two divisions as a grid. Lengths are on one scale that begins at zero. */

afterEach(cleanup);
const amount = (value: string) => ({ value, unit: "EGP" });
const plain = (text: string | null) => (text ?? "").replace(/[\u2066-\u2069]/g, "");

type Steps = NonNullable<CompareView["steps"]>;
const STEPS: Steps = [
  { kind: "start", label: null, figure: amount("300") },
  { kind: "change", label: "Direct", figure: amount("90") },
  { kind: "change", label: "Partner", figure: amount("-75") },
  { kind: "end", label: null, figure: amount("315") },
];
const view = (steps: Steps) =>
  ({
    steps,
    title: { en: "Total Contribution", ar: "…" },
    driver: { en: "Direct made the biggest difference: up 90 EGP.", ar: "…" },
    facts: {
      comparedName: { en: "August 2026", ar: "…" },
      periodName: { en: "September 2026", ar: "…" },
    },
  }) as CompareView;
const draw = (steps: Steps) =>
  render(
    <I18nProvider>
      <Waterfall view={view(steps)} />
    </I18nProvider>,
  );

describe("the steps from one total to the other", () => {
  it("stand on one scale from zero, and each begins where the last one ended", () => {
    const all = placed(STEPS);
    // The highest point is 390.
    expect(all.map(({ low, high }) => [low * 390, high * 390].map(Math.round))).toEqual([
      [0, 300],
      [300, 390],
      [315, 390],
      [0, 315],
    ]);
    expect(all.map(({ level }) => Math.round(level * 390))).toEqual([300, 390, 315, 315]);
  });

  it("go below zero where a total does", () => {
    const all = placed([
      { kind: "start", label: null, figure: amount("50") },
      { kind: "change", label: "A", figure: amount("-120") },
      { kind: "change", label: "B", figure: amount("20") },
      { kind: "end", label: null, figure: amount("-50") },
    ]);
    // From -70 to 50, so that zero is at 70 of 120.
    expect(all.map(({ low, high }) => [low * 120, high * 120].map(Math.round))).toEqual([
      [70, 120],
      [0, 120],
      [0, 20],
      [20, 70],
    ]);
  });

  it("have the exact amounts beside them, with their signs", () => {
    draw(STEPS);
    const picture = screen.getByRole("img", { name: /How it got there: Direct made/ });
    expect(plain(picture.textContent)).toBe(
      "300 EGPAugust 2026+90 EGPDirect−75 EGPPartner315 EGPSeptember 2026",
    );
  });

  it("are left to the list where nobody could see them beside the totals", () => {
    draw([
      { kind: "start", label: null, figure: amount("52528") },
      { kind: "change", label: "Morning", figure: amount("784") },
      { kind: "change", label: "Night", figure: amount("-64") },
      { kind: "end", label: null, figure: amount("53248") },
    ]);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(/made the biggest difference/)).toBeTruthy();
  });
});

/** As the server sends it: the largest first. */
const grid = (
  groups: [string, string, string][],
  more: Partial<{ total: number; buckets: (null | "month")[] }> = {},
) =>
  ({
    kind: "answer",
    groupedBy: ["Shift", "Type"].map((field, index) => ({
      ...{ field, bucket: more.buckets?.[index] ?? null },
    })),
    result: {
      kind: "summary",
      total: more.total ?? groups.length,
      groups: groups.map(([one, other, value]) => ({
        by: [one, other],
        figures: { records: { value, unit: null } },
      })),
    },
  }) as unknown as DatasetAnswer;

describe("two divisions", () => {
  const answer = grid([
    ["Night", "A", "22"],
    ["Night", "B", "20"],
    ["Morning", "B", "4"],
  ]);

  it("make a grid, in which a place without records stays empty", () => {
    const visual = chooseVisual(answer);
    expect(visual).toMatchObject({
      ...{ kind: "heat", measure: "records" },
      ...{ rows: ["Night", "Morning"], columns: ["A", "B"] },
      cells: [
        [{ value: "22" }, { value: "20" }],
        [null, { value: "4" }],
      ],
    });
    if (visual.kind !== "heat") throw new Error("no grid");
    render(
      <I18nProvider>
        <HeatMap {...visual} name="Number of records" />
      </I18nProvider>,
    );
    const cells = screen
      .getByRole("img", { name: /Number of records/ })
      .querySelectorAll("tbody td");
    expect([...cells].map(({ textContent }) => plain(textContent))).toEqual(["22", "20", "–", "4"]);
  });

  it("have their periods along the top, in their order", () => {
    const visual = chooseVisual(
      grid(
        [
          ["2026-12", "B", "9"],
          ["2026-10", "A", "3"],
          ["2026-11", "B", "2"],
        ],
        { buckets: ["month", null] },
      ),
    );
    expect(visual).toMatchObject({
      columns: ["2026-10", "2026-11", "2026-12"],
      rows: ["B", "A"],
      cells: [
        [null, { value: "2" }, { value: "9" }],
        [{ value: "3" }, null, null],
      ],
    });
  });

  it("are a table if something was cut off, goes below zero, or is wanted as one", () => {
    const few: [string, string, string][] = [
      ["Night", "A", "2"],
      ["Morning", "B", "4"],
    ];
    expect(chooseVisual(grid(few, { total: 9 })).kind).toBe("table");
    expect(chooseVisual(grid([["Night", "A", "-2"], ...few.slice(1)])).kind).toBe("table");
    expect(chooseVisual(answer, "table").kind).toBe("table");
    const many = Array.from({ length: 13 }, (_, index): [string, string, string] => [
      ...([`Shift ${index}`, index % 2 === 0 ? "A" : "B", "1"] as [string, string, string]),
    ]);
    expect(chooseVisual(grid(many)).kind).toBe("table");
  });
});
