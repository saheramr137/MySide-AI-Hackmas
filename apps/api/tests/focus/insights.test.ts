import type { FocusContent } from "@myside/contracts";
import { describe, expect, it } from "vitest";
import type { Access } from "../../src/modules/datasets/engine.js";
import { openDesk } from "../../src/modules/focus/desk.js";
import { ranked, scoreOf, type Candidate } from "../../src/modules/focus/insights.js";
import { makePage } from "../../src/modules/focus/page.js";
import { open } from "../datasets/examples.js";

/*
 * What is worth a closer look first. The tables are about unrelated kinds of work, and every number was counted from how they are made, without the
 * product.
 */

const plain = (text = "") => text.replace(/[\u2066-\u2069]/g, "");
const page = (access: Access, ...contents: FocusContent[]) => {
  const remembered = contents.map((content, index) => ({ id: `r-${index}`, content }));
  return makePage(openDesk(access, remembered, "2027-01-04"), remembered);
};

interface Line {
  name: string;
  over: number;
  within: number;
  unknown?: number;
}
/** One record for each: with a value over the limit of 10, within it, or none. The second division goes round, so that it says nothing. */
const counted = (division: string, lines: readonly Line[], more: string[] = []): Access => {
  const rows = lines.flatMap(({ name, over, within, unknown = 0 }) => [
    ...Array.from({ length: over }, () => [name, 12]),
    ...Array.from({ length: within }, () => [name, 5]),
    ...Array.from({ length: unknown }, () => [name, null]),
  ]);
  return open({
    ...{ id: "d", tenantId: "t1", version: 1, columns: ["Day", division, "Level", ...more] },
    rows: rows.map(([name, level], index) => [
      `2026-12-${String((index % 28) + 1).padStart(2, "0")}`,
      ...[name ?? null, level ?? null],
      ...more.map((_, place) => ["Red", "Green", "Blue"][(index + place) % 3] ?? null),
    ]),
    interpretations: { Level: { type: "number", adds: false } },
  });
};
const over = (by: string): FocusContent => ({
  ...{ kind: "flag", field: "Level", op: "more_than", value: "10", by, every: "month" },
  period: { kind: "latest" },
});

describe("where the records over a limit are", () => {
  it("tells how many of all they are apart from how often it is so there", () => {
    // 9 of 20 in one ward, 4 and 2 of 20 in the others: 60% of all 15, and a rate of 45%.
    const { exceptions, briefing } = page(
      counted("Ward", [
        { name: "A", over: 2, within: 18 },
        { name: "B", over: 4, within: 16 },
        { name: "C", over: 9, within: 11, unknown: 2 },
      ]),
      over("Ward"),
    );
    expect(exceptions?.groups).toMatchObject([
      {
        label: "C",
        exceptions: 9,
        known: 20,
        unknown: 2,
        rate: { value: "45" },
        share: { value: "60" },
      },
      { label: "B", exceptions: 4, known: 20, rate: { value: "20" }, share: { value: "26.7" } },
      { label: "A", exceptions: 2, known: 20, rate: { value: "10" }, share: { value: "13.3" } },
    ]);
    expect(exceptions?.concentration).toMatchObject({
      ...{ label: "C", rate: { value: "45" }, share: { value: "60" } },
      // 6 of the other 40.
      elsewhere: { value: "15" },
    });
    expect(briefing?.insight).toMatchObject({
      ...{ kind: "concentration", tone: "risk", view: "exceptions", itemId: "r-0" },
    });
    expect(plain(briefing?.insight?.text.en)).toBe(
      "C has 9 of the 15, which is 60% of all of them. Of its own 20 known values 45% are over the limit, against 15% elsewhere.",
    );
    expect(plain(briefing?.insight?.reason.en)).toBe(
      "It is not only a matter of size: C has 33.3% of the known values, and 60% of what is over the limit.",
    );
  });

  it("leads on into that line, by something else if there is something else", () => {
    const lines = [
      { name: "North", over: 3, within: 17 },
      { name: "South", over: 12, within: 8 },
    ];
    const { briefing, insights } = page(counted("Depot", lines, ["Colour"]), over("Depot"));
    const { next } = briefing?.insight ?? {};
    expect(plain(next?.text.en)).toBe("What is behind South, by Colour?");
    // It has been answered before it is offered: the 12 of this line, divided by three.
    const answer = insights.find(({ id }) => id === next?.id)?.answer.result;
    expect(answer?.kind === "summary" && answer.groups.length).toBe(3);
  });

  it("is silent where the large line only has more records", () => {
    // 60% of the exceptions, and 60% of the records.
    const { exceptions, briefing } = page(
      counted("Team", [
        { name: "Large", over: 12, within: 48 },
        { name: "Small", over: 8, within: 32 },
      ]),
      over("Team"),
    );
    expect(exceptions?.groups[0]).toMatchObject({ share: { value: "60" }, rate: { value: "20" } });
    expect(exceptions?.concentration).toBeNull();
    expect(briefing?.insight?.kind).not.toBe("concentration");
  });

  it("is silent about a few", () => {
    const { exceptions } = page(
      counted("Team", [
        { name: "One", over: 3, within: 5 },
        { name: "Two", over: 1, within: 9 },
      ]),
      over("Team"),
    );
    expect(exceptions?.concentration).toBeNull();
  });

  it("says how many nobody can judge, if they are many", () => {
    const { briefing } = page(
      counted("Team", [
        { name: "One", over: 2, within: 20, unknown: 10 },
        { name: "Two", over: 2, within: 20, unknown: 6 },
      ]),
      over("Team"),
    );
    const all = [briefing?.insight, ...(briefing?.observations ?? [])].map((one) =>
      plain(one?.text.en),
    );
    expect(all).toContain("16 of 60 records have no Level.");
  });
});

describe("which one comes first", () => {
  const candidate = (more: Partial<Candidate>): Candidate => ({
    ...{ kind: "change", tone: "fact", view: "compare", itemId: null, next: null },
    ...{ text: { en: "…", ar: "…" }, reason: { en: "…", ar: "…" } },
    weights: { relevance: 1, size: 0.5, evidence: 1 },
    ...more,
  });
  const weighed = (relevance: number, size: number, evidence = 1) => ({
    weights: { relevance, size, evidence },
  });

  it("counts what the person has spoken of, what goes against them, how large it is and how much of it is known", () => {
    const score = (more: Partial<Candidate>) => scoreOf(candidate(more));
    expect(score(weighed(1, 0.5))).toBeGreaterThan(score(weighed(0.6, 0.5)));
    expect(score({ tone: "risk" })).toBeGreaterThan(score({ tone: "opportunity" }));
    expect(score(weighed(1, 0.9))).toBeGreaterThan(score(weighed(1, 0.2)));
    expect(score(weighed(1, 0.5, 0.4))).toBeLessThan(score(weighed(1, 0.5)));
    // Whatever somebody puts in, it is a part of one.
    for (const size of [-5, 1e9, Number.NaN]) {
      expect(score({ tone: "risk", ...weighed(1, size) })).toBeLessThanOrEqual(1);
      expect(score({ tone: "risk", ...weighed(1, size) })).toBeGreaterThanOrEqual(0);
    }
  });

  it("calls nothing worth a look if nothing stands out", () => {
    const small = candidate({ tone: "opportunity", ...weighed(0.6, 0.1) });
    expect(ranked([small]).insight).toBeNull();
    expect(ranked([small]).observations).toHaveLength(1);
    expect(ranked([])).toEqual({ insight: null, observations: [] });
  });

  it("does not depend on the size of the amounts, or on their unit", () => {
    const money = (factor: number, unit: string): Access =>
      open({
        ...{ id: "d", tenantId: "t1", version: 1, columns: ["Day", "Stall", "Takings"] },
        rows: [
          ["2026-11-01", "Left", 50],
          ["2026-11-15", "Right", 60],
          ["2026-11-30", "Middle", 30],
          ["2026-12-01", "Left", 20],
          ["2026-12-15", "Right", 70],
          ["2026-12-31", "Middle", 30],
        ].map(([day = "", stall = "", amount]) => [
          ...[String(day), String(stall)],
          `${unit} ${Number(amount) * factor}`,
        ]),
      });
    const matters: FocusContent = {
      kind: "metrics",
      measures: [{ op: "sum", field: "Takings" }],
    };
    const [small, large] = [money(1, "EGP"), money(1_000, "JPY")].map(
      (access) => page(access, matters).briefing,
    );
    expect(small?.insight).toMatchObject({ kind: "change" });
    expect(plain(small?.insight?.text.en)).toMatch(/^Left fell most/);
    expect(large?.insight?.kind).toBe(small?.insight?.kind);
    expect(plain(large?.insight?.text.en)).toMatch(/^Left fell most/);
  });
});
