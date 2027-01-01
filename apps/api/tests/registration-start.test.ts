import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { startProgram } from "./program.js";

/*
 * What the program does with its settings when it starts. Nothing here is real, and nothing leaves this machine: the address of
 * the page of WorkOS is worked out here, and nobody opens it.
 */

const SETTINGS = {
  APP_URL: "https://myside.example",
  WORKOS_API_KEY: "sk_test_not_real",
  WORKOS_CLIENT_ID: "client_not_real",
  WORKOS_COOKIE_PASSWORD: "x".repeat(32),
  WORKOS_ORGANIZATION_ID: "org_not_real",
};
const options = { timeout: 30_000 };

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "registration-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test.each([
  ["open", { signUp: true, openSignUp: true }, null],
  ["1", { signUp: true }, "org_not_real"],
])("with %s, people can register, and nothing is there before", options, async (...given) => {
  const [WORKOS_SIGN_UP, offered, organization] = given;
  const path = join(dir, "accounts.db");
  const server = await startProgram({ ...SETTINGS, WORKOS_SIGN_UP, DATABASE_PATH: path });
  try {
    expect(server.outcome, server.said()).toBe("listening");
    const answer = await fetch(`${server.url}/api/session/options`);
    expect(await answer.json()).toEqual({
      ...{ workos: true, visitorDemo: false, demoUsers: [], ...offered },
    });
    const page = await fetch(`${server.url}/api/session/sign-up`, { redirect: "manual" });
    const { origin, searchParams } = new URL(page.headers.get("location") ?? "");
    expect(origin).toBe("https://api.workos.com");
    expect(searchParams.get("screen_hint")).toBe("sign-up");
    // With an organization in the address, WorkOS lets nobody through whom it has not invited.
    expect(searchParams.get("organization_id")).toBe(organization);
  } finally {
    await server.stop();
  }
  const db = openDatabase(path, undefined, "accounts");
  for (const table of ["users", "orders", "tasks", "datasets", "saved_views"]) {
    expect(db.prepare(`SELECT * FROM ${table}`).all(), table).toEqual([]);
  }
  db.close();
});

test.each(["open", "1"])(
  "with %s, a database with demonstration data is refused and left as it is",
  options,
  async (WORKOS_SIGN_UP) => {
    const path = join(dir, "demonstration.db");
    openDatabase(path).close();
    const print = () => createHash("sha256").update(readFileSync(path)).digest("hex");
    const before = print();
    const server = await startProgram({ ...SETTINGS, WORKOS_SIGN_UP, DATABASE_PATH: path });
    if (server.outcome === "listening") await server.stop();
    expect(server.outcome).toBe(1);
    expect(server.said()).toContain("demonstration data");
    expect(print()).toBe(before);
  },
);
