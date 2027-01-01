import { randomUUID } from "node:crypto";
import type {
  DatasetQueryResponse,
  ExploreRequest,
  ExploreResponse,
  FocusResponse,
  ProposeFocusResponse,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { openDatabase } from "../../src/infrastructure/database.js";
import { authKit } from "../../src/integrations/workos/authkit.js";
import { browserAt, type Browser } from "../browser.js";
import {
  API_KEY,
  CLIENT_ID,
  ORGANIZATION_ID,
  startFakeWorkOS,
  type FakeWorkOS,
  type Member,
} from "../fake-workos.js";
import { startServer, type TestServer } from "../server.js";

/*
 * Two people with the same file and different things that matter to them, through the real routes. Both have registered on their own and belong to
 * no organization: the real sign-in runs, and only WorkOS itself is a stand-in. The expected numbers were added up by hand and are not taken from
 * the implementation.
 */

const ORIGIN = "https://myside.test";
const first: Member = { id: "user_01FIRST", firstName: "Hana", role: "", organizationId: null };
const second: Member = { id: "user_01SECOND", firstName: "Samir", role: "", organizationId: null };
type Client = Browser & { put: (path: string, body: unknown) => ReturnType<Browser["post"]> };

const HEADER = "Row ID,Period,Source,Net value (EGP),Contribution (EGP),Days";
const A = [
  "R1,2026-08-01,Direct,400,120,2",
  "R2,2026-08-31,Partner,600,180,4",
  "R3,2026-09-01,Direct,600,150,4",
  "R4,2026-09-07,Direct,300,60,6",
  "R5,2026-09-21,Partner,500,30,8",
  "R6,2026-09-30,Partner,0,0,",
];
const B = A.map((row) => row.replace("500,30,8", "500,105,8"));
const C = [...B, "R7,2026-10-01,Partner,500,100,3", "R8,2026-10-31,Direct,690,260,4"];
const fileOf = (rows: readonly string[]) => [HEADER, ...rows].join("\n");

const FIRST =
  "Track September 2026 total contribution against a monthly 300 EGP target. Compare with August by source. I prefer short answers and charts.";
const SECOND =
  "Treat Days as delivery duration. Flag September 2026 durations over four days by source. I prefer tables.";

let server: TestServer;
let workos: FakeWorkOS;
let one: Client;
let two: Client;

type Body<Kind> = Extract<DatasetQueryResponse, { kind: Kind }>;
const plain = (text: string) => text.replace(/[\u2066-\u2069]/g, "");

async function bring(
  person: Client,
  rows: readonly string[],
  replaces: { datasetId: string; version: number } | null = null,
  title = "Results",
): Promise<{ id: string; version: number }> {
  const { body: preview } = await person.post("/api/datasets/imports", fileOf(rows));
  const read = preview as { importId: string; columns: { index: number; name: string }[] };
  const { status, body } = await person.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title, replaces, shared: false },
    columns: read.columns.map(({ index, name }) => ({
      ...{ index, name, fieldClass: "internal" },
      reading: name === "Days" ? "quantity" : "auto",
    })),
  });
  expect([status, body]).toEqual([200, body]);
  return body as { id: string; version: number };
}
async function say<Kind extends DatasetQueryResponse["kind"]>(
  person: Client,
  datasetId: string,
  text: string,
  kind: Kind,
  more: object = {},
): Promise<Body<Kind>> {
  const { status, body } = await person.post("/api/datasets/query", { datasetId, text, ...more });
  const answer = body as DatasetQueryResponse;
  expect([text, status, answer.kind, answer]).toEqual([text, 200, kind, answer]);
  return answer as Body<Kind>;
}
const focusOf = async (person: Client, id: string) =>
  (await person.get(`/api/datasets/${id}/focus`)).body as FocusResponse;
const idsOf = ({ conversationId, proposal }: Body<"focus_proposal"> | ProposeFocusResponse) => ({
  ...{ conversationId, proposalId: proposal.proposalId },
  items: proposal.items.map(({ id }) => id),
});
async function remember(person: Client, id: string, text: string, isComplete?: boolean) {
  const proposed = await say(person, id, text, "focus_proposal");
  const { status, body } = await person.post(`/api/datasets/${id}/focus/confirm`, {
    ...idsOf(proposed),
    ...(isComplete !== undefined && { isComplete }),
  });
  expect([status, body]).toEqual([200, body]);
  return body as FocusResponse;
}
async function explore<View extends ExploreRequest["view"]>(
  person: Client,
  id: string,
  request: Extract<ExploreRequest, { view: View }>,
) {
  const { status, body } = await person.post(`/api/datasets/${id}/focus/explore`, request);
  expect([status, body]).toEqual([200, body]);
  return body as Extract<ExploreResponse, { view: View }>;
}
const rows = () => server.db.prepare("SELECT count(*) AS count FROM focus_items").get()?.count;
const kindsOf = ({ items }: FocusResponse) => items.map(({ content }) => content.kind).toSorted();

/** Registers, or comes back: there is no difference for the server. */
async function enter(member: Member): Promise<Client> {
  const browser = browserAt(server.url, workos);
  expect(await browser.register(member)).toMatchObject({ status: 302, location: "/data" });
  return { ...browser, put: (path, body) => browser.send("PUT", path, body) };
}
const begin = (db = openDatabase(":memory:", undefined, "accounts")) =>
  startServer({
    ...{ db, demoSignIn: false, origin: ORIGIN, tenantId: ORGANIZATION_ID },
    analysis: engineAnalysis(),
    identity: authKit({
      ...{ apiKey: API_KEY, clientId: CLIENT_ID, organizationId: ORGANIZATION_ID },
      cookiePassword: "a-test-password-of-32-characters",
      redirectUri: `${ORIGIN}/api/session/callback`,
      ...{ offersSignUp: true, acceptsIndividuals: true, api: workos.api },
    }),
  });

beforeEach(async () => {
  workos = await startFakeWorkOS();
  server = await begin();
  one = await enter(first);
  two = await enter(second);
});
afterEach(async () => {
  await server.stop();
  await workos.stop();
});

describe("two people with the same file", () => {
  it("explains what it understood, changes nothing for a cancel or a preview, and then remembers it", async () => {
    const { id } = await bring(one, A);
    expect(await focusOf(one, id)).toMatchObject({ items: [], briefing: null, finding: null });

    const proposed = await say(one, id, FIRST, "focus_proposal");
    const { proposal } = proposed;
    expect(proposal.understoodBy).toBe("rules");
    expect(proposal.items.map(({ text }) => plain(text.en))).toEqual([
      "You look at it by Source",
      "You prefer short answers",
      "You prefer charts",
      "Your monthly Contribution target for September 2026: 300 EGP",
    ]);
    expect(proposal.asksCoverage).toMatchObject({
      ...{ from: "2026-09-01", to: "2026-09-30", records: 4 },
      ...{ firstRecord: "2026-09-01", lastRecord: "2026-09-30" },
    });
    expect(proposal.effects.length).toBeGreaterThan(3);

    // A preview shows the page and stores nothing.
    const { body } = await one.post(`/api/datasets/${id}/focus/preview`, {
      ...idsOf(proposed),
      isComplete: true,
    });
    const preview = body as FocusResponse;
    expect(preview).toMatchObject({ isPreview: true, layout: { view: "briefing" } });
    expect(preview.goal?.progress).toMatchObject({
      ...{ status: "missed", actual: { value: "240" }, apart: { value: "60" } },
      reached: { value: "80" },
    });
    expect(rows()).toBe(0);
    expect(await focusOf(one, id)).toMatchObject({ items: [], briefing: null });

    const cancelled = await say(one, id, "no thanks", "focus", {
      conversationId: proposed.conversationId,
    });
    expect(cancelled.about).toBe("nothing");
    expect(rows()).toBe(0);
    expect((await one.post(`/api/datasets/${id}/focus/confirm`, idsOf(proposed))).status).toBe(409);

    const kept = await remember(one, id, FIRST, true);
    expect(kindsOf(kept)).toEqual(["answers", "breakdown", "coverage", "goal", "look"]);
    expect(kept.coverage).toEqual({ through: "2026-09-30", asks: null });
  });

  it("shows the first one a shortfall of 60, with what each source changed", async () => {
    const { id } = await bring(one, A);
    const page = await remember(one, id, FIRST, true);
    const { progress } = page.goal ?? {};
    expect(progress).toMatchObject({
      ...{ status: "missed", target: { value: "300", unit: "EGP" }, actual: { value: "240" } },
      comparison: {
        previous: { value: "300" },
        change: { value: "-60" },
        changePercent: { value: "-20" },
      },
      facts: {
        ...{ version: 1, unit: "EGP", isComplete: true, dateField: "Period" },
        records: { used: 4, considered: 6 },
      },
    });
    expect(plain(progress?.facts.calculation.en ?? "")).toBe("240 EGP ÷ 300 EGP = 80%");
    expect(page.goal?.contributors.map(({ label, value }) => [label, value.value])).toEqual([
      ["Direct", "210"],
      ["Partner", "30"],
    ]);
    expect(page.compare).toMatchObject({
      by: "Source",
      total: { previous: { value: "300" }, current: { value: "240" }, change: { value: "-60" } },
    });
    expect(page.compare?.rows.map(({ label, change }) => [label, change.value])).toEqual([
      ["Partner", "-150"],
      ["Direct", "90"],
    ]);
    const net = await explore(one, id, {
      ...{ view: "compare", baseline: "period_before" },
      measure: { op: "sum", field: "Net value (EGP)" },
    });
    expect(net.compare.total).toMatchObject({
      previous: { value: "1000" },
      current: { value: "1400" },
      change: { value: "400" },
    });
    expect(plain(page.finding?.text.en ?? "")).toBe(
      "September 2026 is 60 EGP short of your 300 EGP Contribution target.",
    );
    // Two months are no timeline, and the page says so.
    expect(page.timeline).toBeNull();
    expect(page.layout.options.find(({ view }) => view === "timeline")).toMatchObject({
      isPossible: false,
      reason: { en: "Only 2 months have a value, and a timeline needs 3." },
    });
  });

  it("shows the second one two exceptions of three, and one that nobody can judge", async () => {
    const { id } = await bring(two, A);
    const page = await remember(two, id, SECOND, true);
    expect(kindsOf(page)).toEqual(["coverage", "flag", "look", "meaning"]);
    expect(page.layout.view).toBe("exceptions");
    expect(page.look).toBe("tables");
    expect(page.exceptions).toMatchObject({
      ...{ field: "Days", exceptions: 2, known: 3, unknown: 1, rate: { value: "66.7" } },
      comparison: { exceptions: 0, known: 2 },
    });
    expect(page.exceptions?.groups).toEqual([
      // How many of its own, and how many of all of them, are two things.
      {
        ...{ label: "Direct", exceptions: 1, known: 2, unknown: 0 },
        ...{ rate: { value: "50", unit: "%" }, share: { value: "50", unit: "%" } },
      },
      {
        ...{ label: "Partner", exceptions: 1, known: 1, unknown: 1 },
        ...{ rate: { value: "100", unit: "%" }, share: { value: "50", unit: "%" } },
      },
    ]);
    // Two exceptions are no pattern.
    expect(page.exceptions?.concentration).toBeNull();
    expect(page.exceptions?.distribution).toEqual([
      { from: "4", to: "4", count: 1, isException: false },
      { from: "6", to: "6", count: 1, isException: true },
      { from: "8", to: "8", count: 1, isException: true },
    ]);
    expect(plain(page.finding?.text.en ?? "")).toBe(
      "2 of 3 known delivery duration values in September 2026 are over 4 days.",
    );
    // The first thing to ask is about what they set the limit for, and not about an amount that they never spoke of.
    expect(plain(page.briefing?.actions[0]?.text.en ?? "")).toBe(
      "Which records had the highest Days in September 2026?",
    );
    expect(JSON.stringify(page.briefing?.observations)).not.toContain("For every");
    const { records } = await explore(two, id, {
      view: "records",
      subset: { kind: "exceptions", itemId: page.exceptions?.itemId ?? "", of: "exceptions" },
    });
    expect(records.rows.map(({ cells }) => cells[0])).toEqual(["R5", "R4"]);
    const unknown = await explore(two, id, {
      view: "records",
      subset: { kind: "exceptions", itemId: page.exceptions?.itemId ?? "", of: "unknown" },
    });
    expect(unknown.records.rows.map(({ cells }) => cells[0])).toEqual(["R6"]);
    expect(plain(unknown.records.title.en)).toBe("Records without a value in Days, September 2026");
    expect(plain(unknown.records.title.ar)).toMatch(/^سجلات من غير قيمة في Days، /);
  });

  it("answers what needs attention in a new conversation, each from their own rules", async () => {
    const [mine, other] = [await bring(one, A), await bring(two, A)];
    await remember(one, mine.id, FIRST, true);
    await remember(two, other.id, SECOND, true);
    // They sign out, the server starts again with its stored data, and both come back.
    await one.delete("/api/session");
    expect((await one.get(`/api/datasets/${mine.id}/focus`)).status).toBe(401);
    await server.stop();
    server = await begin(server.db);
    [one, two] = [await enter(first), await enter(second)];
    for (const question of ["What needs my attention?", "What should I focus on?"]) {
      const first = await say(one, mine.id, question, "focus");
      const second = await say(two, other.id, question, "focus");
      expect(plain(first.lines.map(({ en }) => en).join(" "))).toMatch(
        /60 EGP short of your 300 EGP Contribution target.*4 records in Results, version 1/,
      );
      expect(plain(second.lines.map(({ en }) => en).join(" "))).toMatch(
        /2 of 3 known delivery duration values in September 2026 are over 4 days\. 1 record has no value/,
      );
      expect([first.intent?.view, second.intent?.view]).toEqual(["goal", "exceptions"]);
    }
    // Nobody reaches the page of the other one.
    expect((await two.get(`/api/datasets/${mine.id}/focus`)).status).toBe(404);
  });
});

describe("a new file", () => {
  it("changes only the page of the person whose file it is, and says what moved since", async () => {
    const [mine, other] = [await bring(one, A), await bring(two, A)];
    await remember(one, mine.id, FIRST, true);
    await remember(two, other.id, SECOND, true);
    const before = await focusOf(two, other.id);
    await bring(one, B, { datasetId: mine.id, version: 1 });
    const page = await focusOf(one, mine.id);
    expect(page.goal?.progress).toMatchObject({
      ...{ status: "reached", actual: { value: "315" }, apart: { value: "15" } },
      reached: { value: "105" },
      comparison: { change: { value: "15" }, changePercent: { value: "5" } },
      fileChange: {
        ...{ earlierVersion: 1, isNew: true },
        earlier: { value: "240" },
        change: { value: "75" },
      },
      facts: { version: 2, isComplete: true },
    });
    expect(page.finding).toMatchObject({ isNew: true, tone: "good" });
    expect(await focusOf(two, other.id)).toEqual(before);

    // Seen once, it is no news any more, and the comparison stays.
    expect((await one.post(`/api/datasets/${mine.id}/focus/seen`, { version: 2 })).status).toBe(
      204,
    );
    const later = await focusOf(one, mine.id);
    expect(later.finding?.isNew).toBe(false);
    expect(later.goal?.progress.fileChange).toMatchObject({
      ...{ isNew: false, change: { value: "75" } },
    });
    const files = await explore(one, mine.id, { view: "compare", baseline: "earlier_file" });
    expect(files.compare.total.change.value).toBe("75");
    expect(files.compare.rows[0]).toMatchObject({ label: "Partner", change: { value: "75" } });
  });

  it("keeps September, and follows the latest complete month only where that was confirmed", async () => {
    const { id } = await bring(one, A);
    await remember(one, id, FIRST, true);
    await bring(one, B, { datasetId: id, version: 1 });
    await bring(one, C, { datasetId: id, version: 2 });
    const moving = await remember(
      one,
      id,
      "Track contribution for the latest complete month against a 300 EGP target",
    );
    const progressBy = ({ briefing }: FocusResponse) =>
      briefing?.goals.map(({ facts, actual }) => [facts.periodName.en, actual.value]);
    // October has records up to its last day, and nobody has said that they are all there.
    expect(progressBy(moving)).toEqual([
      ["September 2026", "315"],
      ["September 2026", "315"],
    ]);
    expect(moving.coverage.asks).toMatchObject({ from: "2026-10-01", records: 2 });
    const closed = await remember(one, id, "October is complete");
    expect(progressBy(closed)).toEqual([
      ["September 2026", "315"],
      ["October 2026", "360"],
    ]);
    const october = closed.briefing?.goals[1];
    expect(october).toMatchObject({
      reached: { value: "120" },
      comparison: { change: { value: "45" }, changePercent: { value: "14.285714" } },
    });
    expect(closed.timeline?.points.map(({ figure }) => figure?.value)).toEqual([
      "300",
      "315",
      "360",
    ]);
    // "October is not complete" takes it back.
    const open = await remember(one, id, "October is not complete yet");
    expect(progressBy(open)).toEqual([
      ["September 2026", "315"],
      ["September 2026", "315"],
    ]);
  });

  it("does not take the last record or the clock for the end of a month", async () => {
    const partial = [...B, "R7,2026-10-01,Partner,500,100,3"];
    const { id } = await bring(one, partial);
    const page = await remember(one, id, "My monthly contribution target is 300 EGP");
    expect(page.goal?.progress).toMatchObject({
      ...{ status: "open", evenPace: null, actual: { value: "100" } },
      facts: { isComplete: false, periodName: { en: "1 October 2026" } },
    });
    expect(page.coverage.asks).toMatchObject({ records: 1, lastRecord: "2026-10-01" });
    expect(plain(page.finding?.text.en ?? "")).toMatch(/short of .* so far\.$/);
    const { body } = await one.put(`/api/datasets/${id}/focus/coverage`, {
      ...{ version: 1, through: "2026-10-31", isComplete: false },
    });
    expect((body as FocusResponse).coverage).toEqual({ through: null, asks: null });
  });

  it("gives nothing of an old rule to a new file with the same name", async () => {
    const { id } = await bring(one, A);
    await remember(one, id, FIRST, true);
    const again = await bring(one, A);
    expect(again.id).not.toBe(id);
    const page = await focusOf(one, again.id);
    expect(kindsOf(page)).toEqual(["answers", "look"]);
    expect(page.goal).toBeNull();
  });
});

describe("trying something", () => {
  it("calculates another target and another limit, and stores nothing", async () => {
    const { id } = await bring(one, B);
    const page = await remember(one, id, FIRST, true);
    const stored = () => server.db.prepare("SELECT content, version FROM focus_items").all();
    const before = stored();
    const { goal } = await explore(one, id, {
      ...{ view: "goal", itemId: page.goal?.progress.itemId ?? "", target: "350" },
    });
    expect(goal).toMatchObject({
      savedTarget: { value: "300" },
      progress: {
        ...{ status: "missed", actual: { value: "315" }, apart: { value: "35" } },
        reached: { value: "90" },
      },
    });
    const said = await say(one, id, "What if I raise my goal to 350?", "focus", { view: "goal" });
    expect(said).toMatchObject({ about: "view", intent: { view: "goal", whatIf: "350" } });
    expect(plain(said.lines[0]?.en ?? "")).toMatch(/would be at 90%\. 35 EGP short/);
    expect(stored()).toEqual(before);
    expect((await focusOf(one, id)).goal?.progress.target.value).toBe("300");

    const other = await bring(two, A);
    const flagged = await remember(two, other.id, SECOND, true);
    const { exceptions } = await explore(two, other.id, {
      ...{ view: "exceptions", itemId: flagged.exceptions?.itemId ?? "", value: "6" },
    });
    expect(exceptions).toMatchObject({
      ...{ exceptions: 1, known: 3, unknown: 1, value: { value: "6" }, savedValue: { value: "4" } },
    });
  });

  it("opens the composition that a sentence asks for, without a model", async () => {
    const { id } = await bring(one, A);
    await remember(one, id, FIRST, true);
    const wanted: [string, string][] = [
      ["Show me the change", "compare"],
      ["show me what changed", "compare"],
      ["Show the records behind that", "records"],
      ["What's behind this number?", "records"],
      ["what if my target was 200", "goal"],
      ["Suppose we lower the goal by 10%", "goal"],
      ["back to my briefing", "briefing"],
    ];
    for (const [text, view] of wanted) {
      const answer = await say(one, id, text, "focus");
      expect([text, answer.about, answer.intent?.view]).toEqual([text, "view", view]);
    }
    const lower = await say(one, id, "Suppose we lower the goal by 10%", "focus");
    expect(lower.intent?.whatIf).toBe("270");
    const missing = await say(one, id, "show me the timeline", "focus");
    expect(missing).toMatchObject({ about: "nothing" });
  });
});

it("shows the records behind an answer if one was given last, and those of the page otherwise", async () => {
  const { id } = await bring(one, A);
  await remember(one, id, FIRST, true);
  const { body } = await one.get(`/api/datasets/${id}/discovery`);
  const { questions } = body as { questions: { id: string; text: { en: string } }[] };
  const bySource = questions.find(({ text }) => /Net value.*Source/.test(text.en));
  const answered = await one.post("/api/datasets/query", {
    ...{ datasetId: id, suggestionId: bySource?.id },
  });
  const { conversationId } = answered.body as Body<"answer">;
  const behind = await say(one, id, "Show the records behind that", "answer", { conversationId });
  expect(behind.result.kind).toBe("records");
  // In a new conversation "that" can only be the page.
  const page = await say(one, id, "Show the records behind that", "focus", { view: "goal" });
  expect(page).toMatchObject({ about: "view", intent: { view: "records" } });
});

describe("keeping and forgetting", () => {
  it("keeps a layout apart from the rules, and gives the original back", async () => {
    const { id } = await bring(one, A);
    await remember(one, id, FIRST, true);
    const { body } = await one.put(`/api/datasets/${id}/focus/layout`, { view: "compare" });
    expect((body as FocusResponse).layout).toMatchObject({ view: "compare", preferred: "compare" });
    const proposed = await say(one, id, "Make this my default view", "focus_proposal", {
      view: "records",
    });
    expect(proposed.proposal.items[0]?.content).toEqual({ kind: "layout", view: "records" });
    const back = await one.put(`/api/datasets/${id}/focus/layout`, { view: null });
    expect((back.body as FocusResponse).layout).toMatchObject({
      view: "briefing",
      preferred: null,
    });
    expect(kindsOf(back.body as FocusResponse)).toContain("goal");
    const not = await one.put(`/api/datasets/${id}/focus/layout`, { view: "timeline" });
    expect(not.status).toBe(400);
  });

  it("forgets one rule, all about one file, or everything, and leaves the data and the other person alone", async () => {
    const [mine, other] = [await bring(one, A), await bring(two, A)];
    const page = await remember(one, mine.id, FIRST, true);
    const second = await remember(two, other.id, SECOND, true);
    const goal = page.items.find(({ content }) => content.kind === "goal");
    await one.delete(`/api/focus/${goal?.id}`);
    const after = await focusOf(one, mine.id);
    expect([after.goal, after.briefing?.goals]).toEqual([null, []]);
    const asked = await say(one, mine.id, "How am I doing against my target?", "focus");
    expect(asked.lines[0]?.en).toMatch(/not told me a target yet/);

    await one.post("/api/focus/clear", { scope: { datasetId: mine.id } });
    expect(kindsOf(await focusOf(one, mine.id))).toEqual(["answers", "look"]);
    await one.post("/api/focus/clear", { scope: "everything" });
    expect(await focusOf(one, mine.id)).toMatchObject({ items: [], briefing: null, finding: null });
    expect((await one.get(`/api/datasets/${mine.id}`)).status).toBe(200);
    expect(await focusOf(two, other.id)).toEqual(second);
  });
});
