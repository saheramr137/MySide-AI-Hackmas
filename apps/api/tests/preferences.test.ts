import type { PreferencesResponse } from "@myside/contracts";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { PreferenceStore } from "../src/modules/preferences/preferences.service.js";
import { startServer, type Client, type TestServer } from "./server.js";

/** Only for tests. It follows the rules that a stored implementation must follow. */
function memoryStore(): PreferenceStore {
  const rows = new Map<string, PreferencesResponse>();
  return {
    read: (userId) => rows.get(userId) ?? null,
    replace(userId, expectedVersion, preferences) {
      if ((rows.get(userId)?.version ?? 0) !== expectedVersion) return false;
      rows.set(userId, { version: expectedVersion + 1, preferences });
      return true;
    },
  };
}

const PATH = "/api/preferences";
let server: TestServer;
let baker: Client;
const change = (expectedVersion: number, changes: object) =>
  baker.patch(PATH, { expectedVersion, changes });

beforeEach(async () => {
  server = await startServer({ preferences: memoryStore() });
  baker = await server.signIn("baker");
});
afterEach(() => server.stop());

test("nothing is set until the person confirms it, and one change leaves the rest", async () => {
  expect((await baker.get(PATH)).body).toEqual({
    version: 0,
    preferences: { ovenCapacity: null, locale: null },
  });
  await change(0, { ovenCapacity: 5 });
  const expected = { version: 2, preferences: { ovenCapacity: 5, locale: "ar" } };
  expect((await change(1, { locale: "ar" })).body).toEqual(expected);
  expect((await baker.get(PATH)).body).toEqual(expected);
  expect((await change(2, { ovenCapacity: null })).body).toMatchObject({
    preferences: { ovenCapacity: null, locale: "ar" },
  });
});

test("A14: they stay private to their person", async () => {
  await change(0, { ovenCapacity: 5 });
  const owner = await server.signIn("owner");
  expect((await owner.get(PATH)).body).toMatchObject({ version: 0 });
  const attempt = { expectedVersion: 1, changes: { ovenCapacity: 9 }, userId: "user-baker" };
  expect((await owner.patch(PATH, attempt)).status).toBe(400);
  expect((await owner.get(`${PATH}?userId=user-baker`)).body).toMatchObject({ version: 0 });
  expect((await baker.get(PATH)).body).toMatchObject({ preferences: { ovenCapacity: 5 } });
});

test("A10: a change based on an old version changes nothing", async () => {
  const results = await Promise.all([
    change(0, { ovenCapacity: 5 }),
    change(0, { ovenCapacity: 7 }),
  ]);
  expect(results.map(({ status }) => status).toSorted()).toEqual([200, 409]);
  expect((await baker.get(PATH)).body).toMatchObject({ version: 1 });
});

test("a store that refuses a late write is reported as stale", async () => {
  const late = await startServer({ preferences: { read: () => null, replace: () => false } });
  const person = await late.signIn("baker");
  const { status, body } = await person.patch(PATH, {
    expectedVersion: 0,
    changes: { locale: "en" },
  });
  await late.stop();
  expect(status).toBe(409);
  expect(body).toMatchObject({ error: { code: "STALE_VERSION" } });
});

test.each([{}, { ovenCapacity: 0 }, { ovenCapacity: 49 }, { locale: "fr" }, { role: "owner" }])(
  "%j is refused",
  async (changes) => {
    expect((await change(0, changes)).status).toBe(400);
  },
);

test("they need a session, and do not exist without a store", async () => {
  expect((await server.anonymous.get(PATH)).status).toBe(401);
  const without = await startServer();
  const person = await without.signIn("baker");
  expect((await person.get(PATH)).status).toBe(404);
  await without.stop();
});
