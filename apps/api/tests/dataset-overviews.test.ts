import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import type { DatasetDetail, DiscoveryResponse } from "@myside/contracts";
import { afterEach, describe, expect, test, vi } from "vitest";
import { openDatabase, transaction, type Database } from "../src/infrastructure/database.js";
import type {
  DatasetAccess,
  DatasetAnalysis,
  DatasetPolicy,
  Discovered,
} from "../src/modules/dataset-api/analysis.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { EXAMPLES } from "../src/modules/dataset-api/examples.js";
import { keepOverviews } from "../src/modules/dataset-api/overviews.js";
import {
  accessTo,
  addVersion,
  findDataset,
  type NewVersion,
} from "../src/modules/dataset-api/store.js";
import { discover as discoverIn } from "../src/modules/datasets/discovery.js";
import { examine } from "../src/modules/datasets/engine.js";
import { fakeIdentity } from "./fake-identity.js";
import { startServer, type Client, type TestServer } from "./server.js";

/*
 * What is kept of an overview must never be a way around access, and never be older than the records, the policy or the
 * readings. The real engine calculates everything, and each test counts how often it had to.
 */

const MINUTE = 60_000;
const START = Date.UTC(2026, 11, 29, 9);

let servers: TestServer[] = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await Promise.all(servers.map((server) => server.stop()));
  servers = [];
});

/** The engine, and how often it read a whole table: to say what stands out, or only which fields there are. */
function counted() {
  const real = engineAnalysis();
  const discover = vi.fn<DatasetAnalysis["discover"]>(real.discover);
  const describeOnly = vi.fn<DatasetAnalysis["describe"]>(real.describe);
  return { analysis: { ...real, discover, describe: describeOnly }, discover, describeOnly };
}
async function start(options: Parameters<typeof startServer>[0] = {}) {
  const { analysis, discover, describeOnly } = counted();
  const people = fakeIdentity();
  const server = await startServer({ analysis, identity: people, ...options });
  servers.push(server);
  const [owner, baker] = [await server.signIn("owner"), await server.signIn("baker")];
  return { server, people, discover, describeOnly, owner, baker };
}

/** Large enough that the names of the kinds and single amounts are on the page. */
const SPENDING = [
  ["2026-10-01", "Food", "$120.50"],
  ["2026-10-15", "Home", "$900.25"],
  ["2026-11-02", "Food", "$80.25"],
  ["2026-11-20", "Fun", "$45.00"],
  ["2026-11-21", "Home", "$10.00"],
  ["2026-11-22", "Fun", "$5.00"],
];
const withKind = (from: string, to: string) =>
  SPENDING.map((row) => row.map((cell) => (cell === from ? to : cell)));
const everything = { Date: "read", Kind: "read", Paid: "read" } as const;
const grantTo = (
  to: { userId: string } | { role: string },
  fields: DatasetPolicy["grants"][number]["fields"] = everything,
) => ({ to, fields, rows: "all" as const });
const own = grantTo({ userId: "user-owner" });

/** Stores a table as an import would. */
const add = (db: Database, more: Partial<NewVersion> = {}) =>
  transaction(db, () =>
    addVersion(db, {
      tenantId: "demo",
      title: "Spending",
      source: "import",
      columns: ["Date", "Kind", "Paid"],
      rows: SPENDING,
      interpretations: { Paid: { type: "money", currency: "USD" } },
      policy: { grants: [own] },
      ...more,
    }),
  ).id;
const setGrants = (db: Database, id: string, grants: DatasetPolicy["grants"]) =>
  db
    .prepare("UPDATE datasets SET policy = ? WHERE id = ?")
    .run(JSON.stringify({ tenantId: "demo", datasetId: id, grants }), id);

const discovery = (client: Client, id: string) => client.get(`/api/datasets/${id}/discovery`);
const detail = (client: Client, id: string) => client.get(`/api/datasets/${id}`);
const overviewOf = async (client: Client, id: string) =>
  (await discovery(client, id)).body as DiscoveryResponse;
const run = (client: Client, datasetId: string, suggestionId: unknown) =>
  client.post("/api/datasets/query", { datasetId, suggestionId });

describe("reading a table once", () => {
  test("is enough for the page, for coming back to it and for a suggestion", async () => {
    const { server, discover, owner } = await start();
    const id = add(server.db);
    const [fields, first] = [(await detail(owner, id)).body, (await discovery(owner, id)).body];
    expect(discover).toHaveBeenCalledTimes(1);
    expect(fields).toMatchObject({ recordCount: 6, fields: [{ type: "date" }, {}, {}] });

    expect((await detail(owner, id)).body).toEqual(fields);
    expect((await discovery(owner, id)).body).toEqual(first);
    const { questions } = first as DiscoveryResponse;
    expect((await run(owner, id, questions[0]?.id)).status).toBe(200);
    expect(discover).toHaveBeenCalledTimes(1);
  });

  test("is all that an overview needs, together with the fields and what has to be confirmed", () => {
    const db = openDatabase(":memory:");
    const person = { tenantId: "demo", userId: "user-owner", roles: ["owner"] };
    const access = accessTo(db, findDataset(db, person, add(db)));
    const { describe: fields, discover } = engineAnalysis();
    const readsOf = (work: (counted: DatasetAccess) => unknown) => {
      const rows = vi.fn(() => access.dataset.rows);
      work({
        ...access,
        dataset: Object.defineProperty({ ...access.dataset }, "rows", { get: rows }),
      });
      return rows.mock.calls.length;
    };
    expect(readsOf(fields)).toBeGreaterThan(0);
    expect(readsOf(discover)).toBe(readsOf(fields));
    expect(discover(access)?.description).toEqual(fields(access));
    db.close();
  });

  test("gives the answers of the engine itself, the first time and later", async () => {
    const { owner, baker } = await start();
    const fresh = await start();
    for (const { id } of EXAMPLES) {
      for (const [client, other] of [
        [owner, fresh.owner],
        [baker, fresh.baker],
      ] as const) {
        const first = await discovery(client, id);
        expect((await discovery(client, id)).body).toEqual(first.body);
        // Another server, which was asked for the fields before.
        await detail(other, id);
        expect(await discovery(other, id)).toMatchObject({
          status: first.status,
          body: first.body as object,
        });
        expect((await detail(client, id)).body).toEqual((await detail(other, id)).body);
      }
    }
  });

  test("serves requests that come together, each with the right answer", async () => {
    const { server, people, discover, owner, baker } = await start();
    const second = server.addPerson(people, "second-owner", "owner");
    const id = add(server.db, {
      policy: { grants: [own, grantTo({ role: "baker" }, { Kind: "read" })] },
    });
    const all = await Promise.all(
      Array.from({ length: 10 }, () => [owner, baker, second])
        .flat()
        .map((client) => discovery(client, id)),
    );
    expect(discover).toHaveBeenCalledTimes(2);
    all.forEach(({ status, body }, index) => {
      expect(status).toBe([200, 200, 404][index % 3]);
      expect(JSON.stringify(body).includes("Paid")).toBe(index % 3 === 0);
    });
  });
});

describe("whose overview it is", () => {
  test("a person never gets what was kept for another, whoever came first", async () => {
    for (const ownerFirst of [true, false]) {
      const { server, owner, baker } = await start();
      const id = add(server.db, {
        policy: {
          grants: [own, grantTo({ role: "baker" }, { Kind: "read", Paid: { totalsBy: null } })],
        },
      });
      const clients = ownerFirst ? [owner, baker] : [baker, owner];
      for (const client of [...clients, ...clients]) await overviewOf(client, id);
      expect(JSON.stringify(await overviewOf(owner, id))).toContain("900.25");
      // Neither a hidden column nor single amounts of one that has only totals.
      expect(JSON.stringify(await overviewOf(baker, id))).not.toMatch(/Date|900\.25|2026-/);
      const { fields } = (await detail(baker, id)).body as DatasetDetail;
      expect(fields.map(({ name }) => name)).toEqual(["Kind", "Paid"]);
      expect(fields[1]).toMatchObject({ type: "money", totalsOnly: { by: null } });
    }
  });

  test("someone without access gets the answer of a dataset that does not exist", async () => {
    const { server, people, discover, owner, baker } = await start();
    const second = server.addPerson(people, "second-owner", "owner");
    const id = add(server.db);
    const { questions } = await overviewOf(owner, id);
    for (const client of [second, baker]) {
      const missing = await detail(client, "nothing");
      for (const read of [detail, discovery]) {
        expect(await read(client, id)).toMatchObject({ status: 404, body: missing.body as object });
      }
      expect((await run(client, id, questions[0]?.id)).status).toBe(404);
    }
    expect((await server.anonymous.get(`/api/datasets/${id}/discovery`)).status).toBe(401);
    expect(discover).toHaveBeenCalledTimes(1);
  });

  test("demonstrations share an engine, but not what it said about the same dataset", async () => {
    const { analysis } = counted();
    const [one, other] = [await start({ analysis }), await start({ analysis })];
    // The same organization, person, ID, version and policy in two databases. Only the records differ.
    add(one.server.db, { id: "same" });
    add(other.server.db, { id: "same", rows: withKind("Food", "Theirs") });
    const [mine, theirs] = [
      JSON.stringify(await overviewOf(one.owner, "same")),
      JSON.stringify(await overviewOf(other.owner, "same")),
    ];
    expect([mine.includes("Food"), mine.includes("Theirs")]).toEqual([true, false]);
    expect([theirs.includes("Food"), theirs.includes("Theirs")]).toEqual([false, true]);
  });

  test("organizations, people and roles are apart even in one place", () => {
    const db = openDatabase(":memory:");
    const { analysis, discover } = counted();
    const overviews = keepOverviews(db, () => analysis, vi.fn());
    const policy = {
      grants: [
        grantTo({ role: "owner" }),
        grantTo({ role: "baker" }, { Kind: "read" }),
        grantTo({ userId: "alone" }, { Date: "read" }),
      ],
    };
    add(db, { id: "same", tenantId: "a", rows: withKind("Food", "OnlyInA"), policy });
    add(db, { id: "same", tenantId: "b", rows: withKind("Food", "OnlyInB"), policy });
    /** Which of these are in what this person gets. */
    const seen = (tenantId: string, userId: string, role: string) => {
      const person = { tenantId, userId, roles: [role] };
      const text = JSON.stringify(overviews.of(findDataset(db, person, "same")));
      return ["OnlyInA", "OnlyInB", "Paid", "Date"].filter((word) => text.includes(word));
    };
    for (let round = 0; round < 2; round++) {
      expect(seen("a", "x", "owner")).toEqual(["OnlyInA", "Paid", "Date"]);
      expect(seen("b", "x", "owner")).toEqual(["OnlyInB", "Paid", "Date"]);
      // The same person after their role has changed, and another person.
      expect(seen("a", "x", "baker")).toEqual(["OnlyInA"]);
      expect(seen("a", "alone", "guest")).toEqual(["Date"]);
      expect(() => seen("a", "x", "guest")).toThrow("There is no such dataset");
    }
    expect(discover).toHaveBeenCalledTimes(4);
    db.close();
  });

  test("an examination for one person cannot be handed over for another", () => {
    const db = openDatabase(":memory:");
    const id = add(db, { policy: { grants: [own, grantTo({ role: "baker" }, { Kind: "read" })] } });
    const accessOf = (role: string) =>
      accessTo(
        db,
        findDataset(db, { tenantId: "demo", userId: `user-${role}`, roles: [role] }, id),
      );
    const [all, little] = [accessOf("owner"), accessOf("baker")];
    expect(JSON.stringify(discoverIn(all))).toContain("Paid");
    // @ts-expect-error There is no place for it, so the compiler refuses it too.
    const found = discoverIn(little, examine(all));
    expect(found).toEqual(discoverIn(little));
    expect(JSON.stringify(found)).not.toMatch(/Paid|Date/);
    db.close();
  });
});

describe("what makes it out of date", () => {
  test("access that ends, at once and also without a new version of the policy", async () => {
    const { server, owner, baker } = await start();
    const id = add(server.db, { policy: { grants: [own, grantTo({ role: "baker" })] } });
    const { questions } = await overviewOf(baker, id);
    await detail(baker, id);

    setGrants(server.db, id, [own, grantTo({ role: "baker" }, { Date: "read", Kind: "read" })]);
    expect(JSON.stringify((await detail(baker, id)).body)).not.toContain("Paid");
    expect(JSON.stringify(await overviewOf(baker, id))).not.toMatch(/Paid|USD/);
    // It was about the column that is gone.
    expect((await run(baker, id, questions[0]?.id)).status).toBe(409);

    setGrants(server.db, id, [own]);
    for (const read of [detail, discovery]) expect((await read(baker, id)).status).toBe(404);
    expect((await run(baker, id, questions[0]?.id)).status).toBe(404);
    expect((await discovery(owner, id)).status).toBe(200);
  });

  test("a session that ends and a role that changes", async () => {
    const { server, people, baker } = await start();
    const id = add(server.db, { policy: { grants: [own, grantTo({ role: "baker" })] } });
    const person = server.addPerson(people, "third", "baker");
    expect((await discovery(person, id)).status).toBe(200);
    people.sessions.set("third", { id: "third", name: "third", role: "owner" });
    expect((await discovery(person, id)).status).toBe(404);
    expect((await discovery(baker, id)).status).toBe(200);
    server.db.exec("DELETE FROM sessions");
    expect((await discovery(baker, id)).status).toBe(401);
  });

  test("a rule about records", async () => {
    const { server, baker } = await start();
    const id = add(server.db, { policy: { grants: [own, grantTo({ role: "baker" })] } });
    expect((await detail(baker, id)).body).toMatchObject({ recordCount: 6 });
    expect(JSON.stringify(await overviewOf(baker, id))).toContain("900.25");
    const rows = [{ field: "Kind", isOneOf: ["Food", "Fun"] }];
    setGrants(server.db, id, [own, { ...grantTo({ role: "baker" }), rows }]);
    expect((await detail(baker, id)).body).toMatchObject({ recordCount: 4 });
    const now = JSON.stringify(await overviewOf(baker, id));
    expect(now).toContain("120.5");
    expect(now).not.toMatch(/900\.25|Home/);
  });

  test("a new version, for everybody who can see it", async () => {
    const { server, owner, baker } = await start();
    const policy = { grants: [own, grantTo({ role: "baker" })] };
    const id = add(server.db, { policy });
    const old = await overviewOf(owner, id);
    await overviewOf(baker, id);
    const rows = [...SPENDING, ["2026-12-01", "Travel", "$5000.00"]];
    add(server.db, { policy, rows, replaces: { datasetId: id, version: 1 } });
    for (const client of [owner, baker]) {
      const now = await overviewOf(client, id);
      expect(now.dataset.version).toBe(2);
      expect(JSON.stringify(now.overview)).toContain('"6161"');
      expect((await detail(client, id)).body).toMatchObject({ version: 2, recordCount: 7 });
    }
    expect((await run(owner, id, old.questions[0]?.id)).status).toBe(409);
  });

  test("a currency that is settled, or changed afterwards", async () => {
    const { server, owner } = await start();
    const id = add(server.db, { interpretations: {} });
    expect(await overviewOf(owner, id)).toMatchObject({ toConfirm: [{ field: "Paid" }] });
    for (const [version, currency] of ["USD", "CAD"].entries()) {
      const { status } = await owner.post(`/api/datasets/${id}/readings`, {
        actionId: randomUUID(),
        version: version + 1,
        columns: [{ name: "Paid", reading: "money", currency }],
      });
      expect(status).toBe(200);
      const { overview, toConfirm } = await overviewOf(owner, id);
      expect(toConfirm).toEqual([]);
      expect(JSON.stringify(overview)).toContain(`"value":"1161","unit":"${currency}"`);
    }
  });

  test("being deleted, and then nothing of it stays in memory", async () => {
    const { server, discover, owner, baker } = await start();
    const { db } = server;
    const id = add(db, { policy: { grants: [own, grantTo({ role: "baker" })] } });
    for (const client of [owner, baker]) await overviewOf(client, id);
    db.exec(`CREATE TEMP TABLE one AS SELECT * FROM datasets WHERE id = '${id}';
      CREATE TEMP TABLE two AS SELECT * FROM dataset_versions WHERE dataset_id = '${id}'`);
    expect((await owner.delete(`/api/datasets/${id}`)).status).toBe(204);
    for (const client of [owner, baker]) {
      for (const read of [detail, discovery]) expect((await read(client, id)).status).toBe(404);
    }
    // Exactly the same rows again, which nothing but memory could tell from the earlier ones.
    db.exec(
      `INSERT INTO datasets SELECT * FROM one; INSERT INTO dataset_versions SELECT * FROM two`,
    );
    expect(discover).toHaveBeenCalledTimes(2);
    for (const client of [owner, baker]) expect((await discovery(client, id)).status).toBe(200);
    expect(discover).toHaveBeenCalledTimes(4);
  });

  test("not the language, because both are always in it", async () => {
    const { server, discover, owner } = await start();
    const id = add(server.db);
    const bodies: DiscoveryResponse[] = [];
    for (const language of ["en", "ar", "en"]) {
      const response = await fetch(`${server.url}/api/datasets/${id}/discovery`, {
        headers: { cookie: owner.cookie, "accept-language": language },
      });
      bodies.push((await response.json()) as DiscoveryResponse);
    }
    const [english, arabic, again] = bodies;
    expect(arabic).toEqual(english);
    expect(again).toEqual(english);
    for (const { text } of again?.questions ?? []) {
      expect(text.en).toMatch(/[a-z]{3}/);
      expect(text.ar).toMatch(/[\u0600-\u06ff]{3}/);
    }
    expect(discover).toHaveBeenCalledTimes(1);
  });
});

describe("what is kept", () => {
  const person = { tenantId: "demo", userId: "user-owner", roles: ["owner"] };
  const answerOf = (size: number): Discovered => ({
    description: { recordCount: 1, fields: [] },
    questions: [],
    overview: null,
    toConfirm: [{ field: "x".repeat(size), type: "text", open: [] }],
  });
  /** An engine that says as much as a test wants. */
  function scripted(size = 0) {
    const db = openDatabase(":memory:");
    const discover = vi.fn((): Discovered | null => answerOf(size));
    const count = vi.fn();
    const overviews = keepOverviews(db, () => ({ ...engineAnalysis(), discover }), count);
    const ask = (id: string) => overviews.of(findDataset(db, person, id));
    return { db, discover, count, overviews, ask };
  }

  test("ends after 15 minutes, however often it was used", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: START });
    const { db, discover, ask } = scripted();
    const id = add(db);
    for (const minute of [0, 5, 14]) {
      vi.setSystemTime(START + minute * MINUTE);
      ask(id);
    }
    expect(discover).toHaveBeenCalledTimes(1);
    vi.setSystemTime(START + 15 * MINUTE);
    ask(id);
    expect(discover).toHaveBeenCalledTimes(2);
  });

  test("has a limit, and what was not used for longest goes first", () => {
    const { db, discover, ask } = scripted(600_000);
    const [first = "", second = "", third = "", last = ""] = [1, 2, 3, 4].map(() => add(db));
    for (const id of [first, second, third]) ask(id);
    ask(first);
    expect(discover).toHaveBeenCalledTimes(3);
    ask(last);
    for (const id of [first, third, last]) ask(id);
    expect(discover).toHaveBeenCalledTimes(4);
    ask(second);
    expect(discover).toHaveBeenCalledTimes(5);
  });

  test("never holds one that is larger than everything together may be", () => {
    const { db, discover, ask } = scripted(2_000_000);
    const id = add(db);
    ask(id);
    expect(ask(id)?.toConfirm).toHaveLength(1);
    expect(discover).toHaveBeenCalledTimes(2);
  });

  test("stays when an answer comes that is too large to be kept", () => {
    // The second is small enough alone, but not together with what it is found by.
    for (const size of [2_000_000, 2_000_000 - JSON.stringify(answerOf(0)).length]) {
      const { db, discover, ask } = scripted();
      const [first = "", second = "", large = ""] = [1, 2, 3].map(() => add(db));
      const small = [ask(first), ask(second)];
      for (const time of [1, 2]) {
        discover.mockReturnValueOnce(answerOf(size));
        expect(ask(large)?.toConfirm[0]?.field).toHaveLength(size);
        // It was calculated again, and the others were not.
        expect([ask(first), ask(second)]).toEqual(small);
        expect(discover).toHaveBeenCalledTimes(2 + time);
      }
    }
  });

  test("is no refusal, no failure and nothing that somebody changed afterwards", () => {
    const { db, discover, count, overviews, ask } = scripted();
    const id = add(db);
    discover.mockReturnValueOnce(null);
    expect(ask(id)).toBeNull();
    discover.mockImplementationOnce(() => {
      throw new Error("broken");
    });
    expect(() => ask(id)).toThrow("broken");
    count.mockImplementationOnce(() => {
      throw new Error("too many");
    });
    expect(() => ask(id)).toThrow("too many");
    expect(discover).toHaveBeenCalledTimes(2);

    for (let time = 0; time < 3; time++) {
      const got = ask(id);
      expect(got?.description.recordCount).toBe(1);
      if (got) got.description.recordCount = 99;
    }
    expect(discover).toHaveBeenCalledTimes(3);
    overviews.forget("another");
    ask(id);
    expect(discover).toHaveBeenCalledTimes(3);
    overviews.forget(id);
    ask(id);
    expect(discover).toHaveBeenCalledTimes(4);
  });

  test("has nothing to do with files that are only looked at", async () => {
    const { server, discover, owner } = await start();
    // Every preview has the same ID and version inside the server.
    const look = async (file: string) => {
      const response = await fetch(`${server.url}/api/datasets/imports`, {
        method: "POST",
        headers: { cookie: owner.cookie, "content-type": "text/csv" },
        body: file,
      });
      const { columns } = (await response.json()) as { columns: { type: string }[] };
      return columns.map(({ type }) => type);
    };
    expect(await look("a\n2026-01-01\n2026-01-02\n")).toEqual(["date"]);
    expect(await look("a\n12.5\n13.5\n")).toEqual(["number"]);
    expect(discover).not.toHaveBeenCalled();
  });
});

describe("a limit for calculating it", () => {
  test("stops one person for a moment, and never what is kept", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: START });
    const { server, discover, owner, baker } = await start({ dailyLimit: 0 });
    const id = add(server.db, { policy: { grants: [own, grantTo({ role: "baker" })] } });
    const other = add(server.db);
    await overviewOf(owner, other);
    const change = server.db.prepare(
      "UPDATE datasets SET policy_version = policy_version + 1 WHERE id = ?",
    );
    for (let time = 1; time < 30; time++) {
      change.run(id);
      expect((await discovery(owner, id)).status).toBe(200);
    }
    change.run(id);
    vi.setSystemTime(START + 20_000);
    const { questions } = await overviewOf(owner, other);
    for (const refused of [await discovery(owner, id), await run(owner, id, questions[0]?.id)]) {
      expect(refused).toMatchObject({ status: 429, body: { error: { code: "RATE_LIMITED" } } });
      expect(refused.headers.get("retry-after")).toBe("40");
    }
    expect(discover).toHaveBeenCalledTimes(30);
    expect((await discovery(owner, other)).status).toBe(200);
    expect((await discovery(baker, id)).status).toBe(200);
    // A dataset that this person may not use is not there, and costs nothing.
    expect((await discovery(baker, other)).status).toBe(404);
    vi.setSystemTime(START + MINUTE);
    expect((await discovery(owner, id)).status).toBe(200);
  });

  test("is apart from the questions to the model", async () => {
    const { server, owner } = await start({ dailyLimit: 1 });
    for (const { id } of EXAMPLES) await discovery(owner, id);
    const count = server.db.prepare(
      "SELECT service, count(*) AS n FROM provider_requests GROUP BY service",
    );
    expect(count.all()).toEqual([{ service: "overview", n: EXAMPLES.length }]);
    const asked = await owner.post("/api/agent/preview", {
      workspace: "orders",
      request: "Show full trays",
      locale: "en",
    });
    expect(asked.status).toBe(200);
  });
});

describe("a page whose overview cannot be calculated", () => {
  /** The baker may not know that the amounts would be divided by date. */
  const policy = {
    fieldClasses: { Kind: "public" as const },
    grants: [own, grantTo({ role: "baker" }, { Kind: "read", Paid: { totalsBy: "Date" } })],
  };
  const withoutRecords = (full: DatasetDetail): DatasetDetail => ({
    ...full,
    recordCount: null,
    fields: full.fields.map((field) => ({ ...field, type: null, unclear: null })),
  });
  const detailOf = async (client: Client) => {
    const { status, body } = await detail(client, "same");
    expect(status).toBe(200);
    return body as DatasetDetail;
  };

  /** A server where it works, and one where it does not, with the same dataset. */
  async function startBoth() {
    vi.useFakeTimers({ toFake: ["Date"], now: START });
    const [usual, other] = [await start(), await start()];
    for (const { db } of [usual.server, other.server]) add(db, { id: "same", policy });
    const logged = vi.fn<(level: string, ...what: unknown[]) => void>();
    for (const level of ["debug", "log", "info", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...what) => logged(level, ...what));
    }
    return { usual, ...other, logged };
  }
  type Both = Awaited<ReturnType<typeof startBoth>>;
  /** Parsers quote what they were reading, and an error can hold more than its message. */
  const failure = Object.assign(
    new TypeError("cannot read Private-Person", { cause: new Error("Private-Cause") }),
    { row: ["Private-Row"] },
  );
  const causes = {
    "the limit": {
      begin: async ({ server, owner, baker }: Both) => {
        for (let time = 0; time < 30; time++) {
          server.db.exec(
            "UPDATE datasets SET policy_version = policy_version + 1 WHERE id <> 'same'",
          );
          for (const client of [owner, baker]) await overviewOf(client, "example-expenses");
        }
      },
      end: () => vi.setSystemTime(START + MINUTE),
      status: 429,
      retryAfter: "60",
      code: "RATE_LIMITED",
      calculated: 0,
    },
    "an error": {
      begin: ({ discover }: Both) =>
        discover.mockImplementation(() => {
          throw failure;
        }),
      end: ({ discover }: Both) => discover.mockImplementation(engineAnalysis().discover),
      status: 500,
      retryAfter: null,
      code: "INTERNAL_ERROR",
      calculated: 1,
    },
  };

  test.each(Object.entries(causes))(
    "still says what is certain without the records, after %s",
    async (_name, { begin, end, status, retryAfter, code, calculated }) => {
      const both = await startBoth();
      const { usual, discover, describeOnly, owner, baker, logged } = both;
      await begin(both);
      const people = [
        [owner, usual.owner],
        [baker, usual.baker],
      ] as const;
      for (const [client, other] of people) {
        const full = await detailOf(other);
        const { questions } = await overviewOf(other, "same");
        expect(full).toMatchObject({ recordCount: 6 });

        discover.mockClear();
        logged.mockClear();
        expect(await detailOf(client)).toEqual(withoutRecords(full));
        // One attempt at most, and no other way to the records.
        expect(discover).toHaveBeenCalledTimes(calculated);
        // Nothing unexpected goes unnoticed, and nothing that the error says is in the log.
        expect(inspect(logged.mock.calls, { depth: null })).not.toMatch(
          /Private|cannot read|TypeError|\.ts:\d/,
        );
        expect(logged.mock.calls).toEqual(calculated ? [["error", "Dataset overview failed"]] : []);

        for (const failed of [
          await discovery(client, "same"),
          await run(client, "same", questions[0]?.id),
        ]) {
          expect(failed).toMatchObject({ status, body: { error: { code } } });
          expect(failed.headers.get("retry-after")).toBe(retryAfter);
        }
      }
      expect(describeOnly).not.toHaveBeenCalled();

      end(both);
      for (const [client, other] of people) {
        expect(await detailOf(client)).toEqual(await detailOf(other));
        expect(await overviewOf(client, "same")).toEqual(await overviewOf(other, "same"));
      }
    },
  );

  test("tells nobody more than they may know, and nothing at all to the others", async () => {
    for (const { begin } of Object.values(causes)) {
      const both = await startBoth();
      const { server, people, owner, baker } = both;
      const second = server.addPerson(people, "second-owner", "owner");
      await begin(both);
      expect((await detailOf(owner)).fields.map(({ name }) => name)).toEqual([
        "Date",
        "Kind",
        "Paid",
      ]);
      const forBaker = await detailOf(baker);
      expect(forBaker.fields).toEqual([
        { name: "Kind", type: null, unclear: null, totalsOnly: null, sharedWithAi: true },
        { name: "Paid", type: null, unclear: null, totalsOnly: { by: null }, sharedWithAi: false },
      ]);
      expect(JSON.stringify(forBaker)).not.toContain("Date");
      const missing = await detail(second, "nothing");
      expect(await detail(second, "same")).toMatchObject({
        status: 404,
        body: missing.body as object,
      });
      expect((await server.anonymous.get("/api/datasets/same")).status).toBe(401);

      setGrants(server.db, "same", [own]);
      expect((await detail(baker, "same")).status).toBe(404);
    }
  });

  test("names the column that totals are divided by, if it is there and this person can read it", async () => {
    const both = await startBoth();
    const { usual, server, baker } = both;
    causes["an error"].begin(both);
    for (const [totalsBy, by] of [
      ["Kind", "Kind"],
      ["Date", null],
      ["Gone", null],
      ["toString", null],
    ] as const) {
      const fields = { Kind: "read", Gone: "read", Paid: { totalsBy } } as const;
      for (const { db } of [usual.server, server]) {
        setGrants(db, "same", [grantTo({ role: "baker" }, fields)]);
      }
      for (const client of [baker, usual.baker]) {
        expect((await detailOf(client)).fields).toMatchObject([
          { name: "Kind", totalsOnly: null },
          { name: "Paid", totalsOnly: { by } },
        ]);
      }
    }
  });
});
