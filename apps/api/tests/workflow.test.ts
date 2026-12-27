import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CompleteTrayResponseSchema,
  OrdersResponseSchema,
  PreviewResponseSchema,
  ViewResponseSchema,
  type PreviewResponse,
  type ViewSpec,
  type WorkspaceId,
} from "@myside/contracts";
import { fullTraysPreview, saferTraysView, traysOfFivePreview } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import type { Interpreter } from "../src/modules/agent/interpreter.js";
import { startServer, type Client, type TestServer } from "./server.js";

let server: TestServer;
let baker: Client;
let owner: Client;

beforeEach(async () => {
  server = await startServer();
  [baker, owner] = [await server.signIn("baker"), await server.signIn("owner")];
});
afterEach(() => server.stop());

const code = ({ body }: { body: unknown }) => (body as { error: { code: string } }).error.code;
const readOrders = async (person: Client) =>
  OrdersResponseSchema.parse((await person.get("/api/orders")).body);
const readView = async (person: Client, workspace: WorkspaceId = "orders") =>
  ViewResponseSchema.parse((await person.get(`/api/view?workspace=${workspace}`)).body);

async function ask(person: Client, request: string, workspace: WorkspaceId = "orders") {
  const res = await person.post("/api/agent/preview", { workspace, request, locale: "en" });
  return PreviewResponseSchema.parse(res.body);
}
async function propose(person: Client, request: string, workspace?: WorkspaceId) {
  const response = await ask(person, request, workspace);
  if (response.status !== "success" && response.status !== "warning") {
    throw new Error(`expected a proposal, got ${JSON.stringify(response)}`);
  }
  return response;
}
const applying = (previewId: string, expectedViewVersion = 0, option = "requested") => ({
  target: "preview",
  actionId: randomUUID(),
  expectedViewVersion,
  previewId,
  option,
});
const completing = (trayNumber = 1, expectedRecordsVersion = 1, capacity = 6) => ({
  actionId: randomUUID(),
  expectedRecordsVersion,
  capacity,
  trayNumber,
});

describe("previewing", () => {
  test("A4 to A6: calculates the documented results and changes nothing", async () => {
    const before = await readOrders(baker);
    const response = await propose(baker, "Only show full trays");
    expect(response).toEqual({ ...fullTraysPreview, previewId: response.previewId });
    expect(await readOrders(baker)).toEqual(before);
    expect((await readView(baker)).current).toBeNull();
  });

  test("results follow the live orders, not prepared ones", async () => {
    await baker.post("/api/trays/complete", completing());
    const response = await propose(baker, "Only show full trays");
    expect(response.requested.simulation).toMatchObject({ total: 8, shown: 6 });
  });

  test("a view that a model invents is refused before it is stored or shown", async () => {
    const invented = { source: "payments", html: "<script>" } as unknown as ViewSpec;
    const wrongWorkspace = traysOfFivePreview.requested.view;
    for (const view of [invented, wrongWorkspace]) {
      const interpret: Interpreter = () => Promise.resolve({ kind: "view", view });
      const other = await startServer({ interpret });
      const person = await other.signIn("baker");
      expect(await ask(person, "anything", "tasks")).toEqual({
        status: "failure",
        reason: "not_understood",
      });
      expect(other.db.prepare("SELECT * FROM previews").all()).toEqual([]);
      await other.stop();
    }
  });

  test("A9: the interpreter is given no customer, order or payment data", async () => {
    let seen: unknown;
    const other = await startServer({
      interpret: (request, context) => {
        seen = { ...request, ...context };
        return Promise.resolve({ kind: "failure", reason: "not_supported" });
      },
    });
    await ask(await other.signIn("baker"), "hello");
    expect(JSON.stringify(seen)).not.toMatch(/sarah|john|price|payment/i);
    await other.stop();
  });

  test("answering someone else's question is refused", async () => {
    const question = await ask(owner, "Help me focus");
    if (question.status !== "question") throw new Error("expected a question");
    const answer = {
      workspace: "orders",
      request: question.choices[0],
      locale: "en",
      answersPreviewId: question.previewId,
    };
    expect(code(await baker.post("/api/agent/preview", answer))).toBe("NOT_FOUND");
    expect((await owner.post("/api/agent/preview", answer)).status).toBe(200);
  });
});

describe("approving a view", () => {
  test("A8: the safer version is saved for its own person only", async () => {
    const { previewId } = await propose(baker, "Only show full trays");
    const res = await baker.post("/api/view/apply", applying(previewId, 0, "alternative"));
    expect(ViewResponseSchema.parse(res.body)).toMatchObject({
      viewVersion: 1,
      current: saferTraysView,
    });
    expect((await readView(baker)).current).toEqual(saferTraysView);
    expect(await readView(owner)).toMatchObject({ viewVersion: 0, current: null });
    expect((await readView(baker, "tasks")).current).toBeNull();
  });

  test("a view that hides urgent work is refused, whatever the client sends", async () => {
    const { previewId } = await propose(baker, "Only show full trays");
    const res = await baker.post("/api/view/apply", applying(previewId));
    expect([res.status, code(res)]).toEqual([422, "UNSAFE_VIEW"]);
    const smuggled = { ...applying(previewId), view: fullTraysPreview.requested.view };
    expect((await baker.post("/api/view/apply", smuggled)).status).toBe(400);
    expect((await readView(baker)).viewVersion).toBe(0);
  });

  test("another person's preview cannot be applied or even detected", async () => {
    const { previewId } = await propose(baker, "Trays of five");
    const theirs = await owner.post("/api/view/apply", applying(previewId));
    const unknown = await owner.post("/api/view/apply", applying("nothing"));
    expect(theirs).toMatchObject({ status: 404, body: unknown.body });
  });

  test("A10: a stale view version changes nothing", async () => {
    const [first, second] = [
      await propose(baker, "Trays of five"),
      await propose(baker, "Show trays"),
    ];
    await baker.post("/api/view/apply", applying(first.previewId));
    for (const version of [0, 1]) {
      const res = await baker.post("/api/view/apply", applying(second.previewId, version));
      expect([res.status, code(res)]).toEqual([409, "STALE_VERSION"]);
    }
    expect((await readView(baker)).viewVersion).toBe(1);
  });

  test("a preview of orders that have changed since has expired", async () => {
    const { previewId } = await propose(owner, "Trays of five");
    await baker.post("/api/trays/complete", completing());
    const res = await owner.post("/api/view/apply", applying(previewId));
    expect([res.status, code(res)]).toEqual([410, "PREVIEW_EXPIRED"]);
  });

  test("an old preview has expired", async () => {
    const { previewId } = await propose(baker, "Trays of five");
    server.db.prepare("UPDATE previews SET created_at = ?").run(Date.now() - 3_700_000);
    expect(code(await baker.post("/api/view/apply", applying(previewId)))).toBe("PREVIEW_EXPIRED");
  });

  test("a retry gets the first answer; the original view can be restored", async () => {
    const { previewId } = await propose(baker, "Trays of five");
    const request = applying(previewId);
    const first = await baker.post("/api/view/apply", request);
    expect((await baker.post("/api/view/apply", request)).body).toEqual(first.body);

    const restore = {
      target: "original",
      actionId: randomUUID(),
      expectedViewVersion: 1,
      workspace: "orders",
    };
    await baker.post("/api/view/apply", restore);
    expect(await readView(baker)).toMatchObject({ viewVersion: 2, current: null });
  });
});

describe("baking a tray", () => {
  test("A2: changes both orders at once, for everyone", async () => {
    const res = await baker.post("/api/trays/complete", completing());
    expect(CompleteTrayResponseSchema.parse(res.body).completed.portions).toHaveLength(2);
    const { orders, recordsVersion } = await readOrders(owner);
    expect(orders.map((o) => `${o.completed}/${o.quantity}`)).toEqual(["4/4", "2/10"]);
    expect(recordsVersion).toBe(2);
  });

  test("A3: retries, even at the same moment, count once", async () => {
    const request = completing();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => baker.post("/api/trays/complete", request)),
    );
    expect(new Set(results.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect((await readOrders(baker)).orders.map((o) => o.completed)).toEqual([4, 2]);
  });

  test("two people's different actions on the same tray: only one succeeds", async () => {
    const results = await Promise.all(
      [completing(), completing()].map((request) => baker.post("/api/trays/complete", request)),
    );
    expect(results.map((res) => res.status).toSorted()).toEqual([200, 409]);
    expect((await readOrders(baker)).recordsVersion).toBe(2);
  });

  test("an action ID cannot be reused for something else", async () => {
    const request = completing();
    await baker.post("/api/trays/complete", request);
    const res = await baker.post("/api/trays/complete", { ...request, trayNumber: 2 });
    expect([res.status, code(res)]).toEqual([409, "ACTION_ID_REUSED"]);
  });

  test("only a baker may do it, and only for a tray that exists", async () => {
    expect(code(await owner.post("/api/trays/complete", completing()))).toBe("FORBIDDEN");
    expect(code(await baker.post("/api/trays/complete", completing(4)))).toBe("NOT_FOUND");
    expect((await readOrders(baker)).recordsVersion).toBe(1);
  });

  test("a saved view is tested again, and reports a risk that has appeared since", async () => {
    // Trays of seven are all full, so hiding partial ones is safe until an order changes.
    const interpret: Interpreter = () =>
      Promise.resolve({
        kind: "view",
        view: { ...fullTraysPreview.requested.view, capacity: 7 } as ViewSpec,
      });
    const other = await startServer({ interpret });
    const person = await other.signIn("baker");
    const { previewId } = await propose(person, "anything");
    expect((await person.post("/api/view/apply", applying(previewId))).status).toBe(200);
    other.db.exec("UPDATE orders SET quantity = 9 WHERE id = 'john-001'");
    expect((await readView(person)).current?.risks).toMatchObject([{ severity: "blocking" }]);
    await other.stop();
  });
});

test("orders, views and sessions survive a restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "myside-db-"));
  const path = join(dir, "test.db");
  const first = await startServer({ db: openDatabase(path) });
  const person = await first.signIn("baker");
  const { previewId } = await propose(person, "Trays of five");
  await person.post("/api/view/apply", applying(previewId));
  await person.post("/api/trays/complete", completing(1, 1, 5));
  await first.stop();
  first.db.close();

  const second = await startServer({ db: openDatabase(path) });
  const get = async (url: string): Promise<unknown> =>
    (await fetch(second.url + url, { headers: { cookie: person.cookie } })).json();
  const orders = OrdersResponseSchema.parse(await get("/api/orders"));
  expect(orders.orders.map((order) => order.completed)).toEqual([4, 1]);
  const view = ViewResponseSchema.parse(await get("/api/view?workspace=orders"));
  expect(view).toMatchObject({ viewVersion: 1, current: { view: { capacity: 5 } } });
  await second.stop();
  second.db.close();
  await rm(dir, { recursive: true });
});

describe("fixed phrases", () => {
  const outcome = (response: PreviewResponse) =>
    "requested" in response
      ? response.requested.view
      : response.status === "failure"
        ? response.reason
        : response.status;

  test.each([
    ["en", "Only show full trays", { visibility: { rule: "full_trays_only" }, capacity: 6 }],
    ["en", "My oven only fits five at a time", { visibility: { rule: "all" }, capacity: 5 }],
    ["en", "trays of 8", { capacity: 8 }],
    [
      "en",
      "Show full trays plus pickups within 20 minutes",
      { visibility: { keepPickupsWithinMinutes: 20 } },
    ],
    ["en", "Show the biggest orders first, as cards", { source: "orders" }],
    ["ar", "اعرض الصواني الممتلئة فقط", { visibility: { rule: "full_trays_only" } }],
    ["ar", "فرني يتسع لخمس قطع فقط في المرة", { capacity: 5 }],
    ["ar", "صوانٍ سعتها ٨", { capacity: 8 }],
    ["ar", "اعرض أكبر الطلبات أولًا كبطاقات", { source: "orders" }],
  ])("%s: %s", async (locale, request, expected) => {
    const res = await baker.post("/api/agent/preview", { workspace: "orders", request, locale });
    expect(outcome(PreviewResponseSchema.parse(res.body))).toMatchObject(expected);
  });

  test.each([
    ["Don't show full trays", "not_supported"],
    ["Only show full trays and delete the orders", "not_supported"],
    ["trays of 500", "not_supported"],
    ["Show me the payments", "not_permitted"],
  ])("does not guess: %s", async (request, reason) => {
    expect(outcome(await ask(baker, request))).toBe(reason);
  });

  test.each(["en", "ar"])("every choice in a question is understood (%s)", async (locale) => {
    const request = locale === "en" ? "Help me focus" : "ساعدني على التركيز";
    const send = async (text: string) =>
      PreviewResponseSchema.parse(
        (await baker.post("/api/agent/preview", { workspace: "orders", request: text, locale }))
          .body,
      );
    const question = await send(request);
    if (question.status !== "question") throw new Error("expected a question");
    for (const choice of question.choices) expect((await send(choice)).status).toBe("success");
  });
});
