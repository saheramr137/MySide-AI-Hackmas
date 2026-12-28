import type { MeResponse, OrderFilesResponse, OrderImportPreview } from "@myside/contracts";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test } from "vitest";
import { box } from "../src/integrations/box/box.js";
import { ORDERS_FOLDER, startFakeBox, type FakeBox } from "./fake-box.js";
import { startBoxDemo } from "./live/box-demo-app.js";
import { readExample } from "./live/box-trial.js";

let fake: FakeBox;
let demo: Awaited<ReturnType<typeof startBoxDemo>>;
const start = () =>
  startBoxDemo({
    files: box({
      ...{ baseUrl: fake.baseUrl, ordersFolder: ORDERS_FOLDER },
      isDownloadAddress: (url) => url.origin === fake.baseUrl,
    }),
    ...{ ownerPort: 0, bakerPort: 0 },
  });
beforeEach(async () => {
  fake = await startFakeBox();
  fake.put("orders.csv", await readExample("orders.csv"));
  demo = await start();
});
afterEach(async () => {
  await demo.stop();
  fake.stop();
});

async function signIn(port: number) {
  const url = `http://127.0.0.1:${port}`;
  const cookieOf = (response: Response) =>
    response.headers
      .getSetCookie()
      .map((line) => line.split(";")[0] ?? "")
      .filter((pair) => !pair.endsWith("="))
      .join("; ");
  const begun = await fetch(`${url}/api/session/sign-in`, { redirect: "manual" });
  const back = await fetch(url + (begun.headers.get("location") ?? ""), {
    ...{ redirect: "manual", headers: { cookie: cookieOf(begun) } },
  });
  const cookie = cookieOf(back);
  return (path: string, body?: object) =>
    fetch(url + path, {
      headers: { cookie, "content-type": "application/json" },
      ...(body && { method: "POST", body: JSON.stringify(body) }),
    });
}
const ordersOf = async (ask: Awaited<ReturnType<typeof signIn>>) =>
  ((await (await ask("/api/orders")).json()) as { orders: unknown[] }).orders.length;

test("the owner imports, the baker sees it and has no access to Box, and a new start is empty again", async () => {
  const owner = await signIn(demo.ownerPort);
  const baker = await signIn(demo.bakerPort);
  expect(((await (await owner("/api/me")).json()) as MeResponse).role).toBe("owner");
  expect(((await (await baker("/api/me")).json()) as MeResponse).role).toBe("baker");
  expect((await baker("/api/imports/orders/files")).status).toBe(403);
  const before = await ordersOf(baker);

  const { files } = (await (await owner("/api/imports/orders/files")).json()) as OrderFilesResponse;
  const seen = (await (
    await owner("/api/imports/orders/preview", { fileId: files[0]?.id })
  ).json()) as OrderImportPreview;
  const { id: fileId, version, checksum } = seen.file;
  const request = { actionId: randomUUID(), fileId, version, checksum };
  expect((await owner("/api/imports/orders/confirm", request)).status).toBe(200);
  expect(await ordersOf(baker)).toBe(before + 6);

  await demo.stop();
  demo = await start();
  expect(await ordersOf(await signIn(demo.ownerPort))).toBe(before);
});
