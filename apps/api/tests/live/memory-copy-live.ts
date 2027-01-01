/*
 * The search copy of conditions with the real Pinecone. Made-up conditions only, in a namespace of their own that no person has, and everything is
 * deleted again at the end, whatever happens.
 *
 *   npm run memory:copy                 shows what would be sent, and sends nothing
 *   npm run memory:copy -- --live       does it: about 20 small requests to the index, and none to Gemini
 *
 * With `--live` it needs PINECONE_INDEX and PINECONE_API_KEY, or PINECONE_CONNECTOR_URL, in the environment of this process alone.
 * Nothing that it prints holds a key or an address.
 */
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { loadEnv } from "../../src/config/env.js";
import { findIndex } from "../../src/integrations/pinecone/find-index.js";
import { pineconeMemory } from "../../src/integrations/pinecone/memory-index.js";
import { startFakePinecone } from "../fake-pinecone.js";

const isLive = process.argv.includes("--live");
if (isLive && process.env.CI) throw new Error("Live checks do not run in CI");

/** The oldest first: the one that is looked for would be left out without a search. */
const CONDITIONS = [
  "when I prepare the weekly delivery plan",
  "while I am on the phone with a client",
  "on Monday mornings",
  "when somebody in the team is ill",
  "before a public holiday",
  "at the end of the month",
  "لما أكون بجهّز خطة التوصيل",
];
const SEARCHES: readonly (readonly [string, string])[] = [
  ["delivery plan", "c-0"],
  ["holiday", "c-4"],
  ["خطة التوصيل", "c-6"],
];
const namespace = createHash("sha256").update(`check ${randomUUID()}`).digest("hex");

const standIn = isLive ? null : await startFakePinecone();
const env = loadEnv();
if (isLive && !env.memoryCopy)
  throw new Error(`No index is configured: ${env.memoryCopyProblem ?? "nothing is set"}`);
/** The same way as the server: Pinecone says where the index is, and only that address gets the key. */
async function addressOf(): Promise<string> {
  if (standIn) return standIn.url;
  const { url, name, apiKey } = env.memoryCopy ?? {};
  if (apiKey === undefined) return url ?? "";
  const found = await findIndex({ apiKey, name, url }, AbortSignal.timeout(10_000));
  if ("problem" in found) throw new Error(found.problem);
  return found.url;
}
const copy = pineconeMemory({
  baseUrl: await addressOf(),
  apiKey: standIn ? undefined : env.memoryCopy?.apiKey,
});
const signal = () => AbortSignal.timeout(10_000);
const search = (text: string) =>
  copy.search({ namespace, scopes: ["global"], text, topK: 5, signal: signal() }) as Promise<
    { id: string; version: number }[]
  >;
let failed = 0;
const say = (isRight: boolean, what: string) => {
  if (!isRight) failed++;
  console.log(`${isRight ? "ok  " : "FAIL"} ${what}`);
};
/** What was written can take a moment to be found. */
async function until(what: string, isThere: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < (isLive ? 20 : 1); attempt++) {
    if (await isThere()) return say(true, what);
    if (isLive) await wait(1_000);
  }
  say(false, what);
}

console.log(
  isLive
    ? "With the real index."
    : "Without --live: a stand-in on this computer, and nothing is sent.",
);
try {
  for (const [index, text] of CONDITIONS.entries()) {
    await copy.put({ namespace, id: `c-${index}`, version: 1, scope: "global", text }, signal());
  }
  say(true, `${CONDITIONS.length} conditions written`);
  for (const [text, wanted] of SEARCHES) {
    await until(
      `"${text}" finds ${wanted} first`,
      async () => (await search(text))[0]?.id === wanted,
    );
  }
  const corrected = { id: "c-0", version: 2, scope: "global", text: "when I plan my holidays" };
  await copy.put({ namespace, ...corrected }, signal());
  await until("a corrected condition has its new version", async () =>
    (await search("holidays")).some(({ id, version }) => id === "c-0" && version === 2),
  );
  await copy.remove({ namespace, id: "c-4" }, signal());
  await until("a deleted one is not found any more", async () =>
    (await search("public holiday")).every(({ id }) => id !== "c-4"),
  );
  await copy.remove({ namespace, id: "never-there" }, signal());
  say(true, "deleting something that is not there is no failure");
  const elsewhere = createHash("sha256").update("nobody").digest("hex");
  const empty = (await copy
    .search({ namespace: elsewhere, scopes: ["global"], text: "plan", topK: 5, signal: signal() })
    .catch(() => [])) as unknown[];
  say(empty.length === 0, "another namespace has none of it");
} finally {
  for (const index of CONDITIONS.keys()) {
    await copy
      .remove({ namespace, id: `c-${index}` }, signal())
      .catch(() => say(false, `c-${index} is still there`));
  }
  await until(
    "everything is deleted again",
    async () => (await search("plan").catch(() => [])).length === 0,
  );
  if (standIn) {
    console.log(`\nThis would be sent, ${standIn.sent.length} requests in all. The first two:`);
    for (const { path, body } of standIn.sent.slice(0, 2))
      console.log(`  POST ${path}\n  ${body.trim()}`);
    await standIn.stop();
  }
}
console.log(`\n${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
