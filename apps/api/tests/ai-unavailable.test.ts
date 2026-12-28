import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fullTraysPreview } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openOperations } from "../src/infrastructure/operations.js";
import { HttpError } from "../src/middleware/errors.js";
import type { Assistant } from "../src/modules/agent/assistant.js";
import {
  providerBudget,
  withinBudget,
  type BudgetLimits,
} from "../src/modules/agent/provider-budget.js";
import { ModelError, type AgentModel, type ModelRequest } from "../src/modules/agent/workflow.js";
import { startServer, type Client, type TestServer } from "./server.js";

const down: Assistant = () => Promise.reject(new HttpError("PROVIDER_UNAVAILABLE", "down"));

describe("when the model cannot answer", () => {
  let server: TestServer;
  let baker: Client;
  let interpret: Assistant;
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    interpret = down;
    server = await startServer({ interpret: (...args) => interpret(...args) });
    baker = await server.signIn("baker");
  });
  afterEach(async () => {
    await server.stop();
    vi.restoreAllMocks();
  });
  const ask = (request: string, more: object = {}) =>
    baker.post("/api/agent/preview", { workspace: "orders", request, locale: "en", ...more });

  test("a set phrase is matched, says so, and is judged on the records like any other", async () => {
    const { status, body } = await ask("Only show full trays");
    const { previewId, ...rest } = body as { previewId: string };
    expect(status).toBe(200);
    expect(rest).toEqual({
      ...fullTraysPreview,
      previewId: undefined,
      withoutModel: true,
    });
    const apply = (option: string) =>
      baker.post("/api/view/apply", {
        target: "preview",
        actionId: randomUUID(),
        expectedViewVersion: 0,
        previewId,
        option,
      });
    expect((await apply("requested")).status).toBe(422);
    expect((await apply("alternative")).status).toBe(200);
  });

  test("a question from a set phrase says so as well", async () => {
    expect((await ask("Help me focus")).body).toMatchObject({
      status: "question",
      withoutModel: true,
    });
  });

  test("any other request stays an outage and is not passed off as a refusal", async () => {
    for (const request of ["Put my morning in order", "What did customers pay?"]) {
      expect(await ask(request)).toMatchObject({
        status: 503,
        body: { error: { code: "PROVIDER_UNAVAILABLE" } },
      });
    }
  });

  test("an answer to a question is not taken for a new request", async () => {
    interpret = () => Promise.resolve({ kind: "question", question: "Which?", choices: [] });
    const { previewId } = (await ask("Arrange my trays")).body as { previewId: string };
    interpret = down;
    expect((await ask("trays of 6", { answersPreviewId: previewId })).status).toBe(503);
  });

  test("an answer of the model is never marked", async () => {
    interpret = () => Promise.resolve({ kind: "view", view: fullTraysPreview.requested.view });
    expect((await ask("Only show full trays")).body).not.toHaveProperty("withoutModel");
  });
});

describe("the budget for calls to a provider", () => {
  const limits: BudgetLimits = { callsPerMinute: 3, callsPerDay: 5, demoCallsPerDay: 2 };
  const request = {} as ModelRequest;
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const start = (reply: AgentModel = () => Promise.resolve("ok")) => {
    const db = openOperations(":memory:");
    const budget = providerBudget(db, limits);
    const model = vi.fn(reply);
    const [accounts, demo] = (["accounts", "demo"] as const).map((traffic) => {
      const limited = withinBudget(model, budget, traffic);
      return () => limited(request).catch((error: unknown) => error);
    }) as [() => Promise<unknown>, () => Promise<unknown>];
    return { model, accounts, demo, budget };
  };

  test("holds back what would exceed a minute, and says how long to wait", async () => {
    const { accounts, model } = start();
    for (let i = 0; i < 3; i++) expect(await accounts()).toBe("ok");
    vi.advanceTimersByTime(20_000);
    expect(await accounts()).toMatchObject({ kind: "rate_limited", retryAfterMs: 40_000 });
    vi.advanceTimersByTime(40_000);
    expect(await accounts()).toBe("ok");
    expect(model).toHaveBeenCalledTimes(4);
  });

  test("keeps demonstrations to their share, and leaves the rest to accounts", async () => {
    const { accounts, demo } = start();
    expect([await demo(), await demo()]).toEqual(["ok", "ok"]);
    vi.advanceTimersByTime(60_000);
    expect(await demo()).toMatchObject({ kind: "quota_exhausted", retryable: false });
    for (let i = 0; i < 3; i++) expect(await accounts()).toBe("ok");
    expect(await accounts()).toMatchObject({ kind: "quota_exhausted" });
    vi.advanceTimersByTime(24 * 3_600_000);
    expect(await demo()).toBe("ok");
  });

  test.each(["quota_exhausted", "authentication"] as const)(
    "sends nothing for a while after %s",
    async (kind) => {
      const { accounts, demo, model } = start(() => Promise.reject(new ModelError(kind)));
      await accounts();
      for (let i = 0; i < 5; i++) expect(await demo()).toMatchObject({ kind: "quota_exhausted" });
      expect(model).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(10 * 60_000);
      await accounts();
      expect(model).toHaveBeenCalledTimes(2);
    },
  );

  test("counts a call that failed, and tries again after a passing failure", async () => {
    const { accounts, model } = start(() => Promise.reject(new ModelError("server_error")));
    for (let i = 0; i < 4; i++) await accounts();
    expect(model).toHaveBeenCalledTimes(3);
  });

  test("a restart does not forget, and speech is counted on its own", () => {
    const home = mkdtempSync(join(tmpdir(), "myside-budget-"));
    try {
      const path = join(home, "myside.db");
      const first = openOperations(path);
      for (let i = 0; i < 5; i++) providerBudget(first, limits).take("speech", "accounts");
      first.close();
      const second = openOperations(path);
      const budget = providerBudget(second, limits);
      expect(budget.take("speech", "accounts")).toMatchObject({ isDaily: true });
      expect(budget.take("model", "accounts")).toBeNull();
      second.close();
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
