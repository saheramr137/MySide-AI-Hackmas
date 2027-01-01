import { randomUUID } from "node:crypto";
import {
  PreviewResponseSchema,
  SpeechVoicesSchema,
  SpeechWordsSchema,
  type DatasetQueryResponse,
  type DatasetSummary,
  type ImportPreview,
  type SavedViewSummary,
  type SpeechSubject,
} from "@myside/contracts";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import type { AgentModel } from "../src/modules/agent/workflow.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import type { Identity } from "../src/modules/session/identity-provider.js";
import { SpeechError, type SpeechAudio, type SpeechProvider } from "../src/modules/speech/speak.js";
import { fakeIdentity, realBaker, realOwner, realPerson } from "./fake-identity.js";
import { startServer, type Client, type TestServer } from "./server.js";
import { slowService } from "./slow-service.js";

/*
 * Reading something aloud through the API. The voices are stand-ins that note down which words they get, so these tests say what
 * leaves the server and when, and nothing about how a provider sounds. The words themselves are tested in `speech/`.
 */

const SOUND = Buffer.from("ID3 made-up sound");
const TENANT = "org_studio";

let identity: ReturnType<typeof fakeIdentity>;
let server: TestServer;
/** What the voices were given to read. */
let given: string[];
let log: MockInstance<typeof console.error>;
/** What the model does next. */
let replies: { tool: string; input: object }[];
const model: AgentModel = () => {
  const reply = replies.shift();
  if (!reply) throw new Error("The script has ended");
  return Promise.resolve({ calls: [reply] });
};

const soundOf = (...parts: Buffer[]): SpeechAudio => ({
  type: "audio/mpeg",
  chunks: (async function* () {
    for (const part of parts) yield await Promise.resolve(part);
  })(),
});
const reads: SpeechProvider = ({ text }) => {
  given.push(text);
  return Promise.resolve(soundOf(SOUND));
};

beforeEach(() => {
  identity = fakeIdentity();
  given = [];
  replies = [];
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await (server as TestServer | undefined)?.stop();
});

async function start(options: Parameters<typeof startServer>[0] = {}) {
  server = await startServer({
    analysis: engineAnalysis(model),
    voices: { deepgram: reads, gemini: reads },
    ...options,
  });
}
const real = () => ({ identity, tenantId: TENANT });
const signIn = ({ id, role }: Identity) => server.addPerson(identity, id, role);

async function ask(person: Client, datasetId: string, input: object): Promise<SpeechSubject> {
  replies.push({ tool: "plan_query", input });
  const question = { datasetId, text: "How many by destination, client or month?" };
  const { status, body } = await person.post("/api/datasets/query", question);
  const answer = body as Extract<DatasetQueryResponse, { kind: "answer" }>;
  expect([status, answer.kind]).toEqual([200, "answer"]);
  return { kind: "answer", conversationId: answer.conversationId, answerId: answer.answerId };
}
/** Public columns of made-up records, so a voice may have it. */
const byDestination = {
  kind: "summary",
  groupBy: [{ field: "Destination" }],
  measures: [{ as: "shipments", op: "count" }],
};
/** The client is internal, and so is the amount. */
const byClient = {
  kind: "summary",
  groupBy: [{ field: "Client" }],
  measures: [{ as: "amount", op: "sum", field: "Amount" }],
};
const words = async (person: Client, subject: unknown, locale = "en") => {
  const { status, body } = await person.post("/api/speech/words", { subject, locale });
  return status === 200 ? SpeechWordsSchema.parse(body) : codeOf({ status, body });
};
const listen = (person: Client, subject: unknown, more: object = {}, signal?: AbortSignal) =>
  fetch(`${server.url}/api/speech/audio`, {
    method: "POST",
    headers: { cookie: person.cookie, "content-type": "application/json" },
    body: JSON.stringify({ subject, locale: "en", trigger: "click", ...more }),
    ...(signal && { signal }),
  });
/** What came back: the sound, a silence or an error. */
async function heard(response: Response) {
  if (response.headers.get("content-type")?.startsWith("audio/")) {
    return Buffer.from(await response.arrayBuffer()).toString("latin1");
  }
  const body: unknown = await response.json();
  return response.status === 200 ? body : codeOf({ status: response.status, body });
}
const codeOf = ({ status, body }: { status: number; body: unknown }) => [
  status,
  (body as { error?: { code: string } }).error?.code,
];
const NOT_FOUND = [404, "NOT_FOUND"];
const CHANGED = [409, "STALE_VERSION"];
const SIGNED_OUT = [401, "UNAUTHENTICATED"];
const REFUSED = [400, "BAD_REQUEST"];
const ONLY_ON_PAGE = { kind: "silent", reason: "only_on_page" };
const UNAVAILABLE = { kind: "silent", reason: "unavailable" };

async function bring(person: Client, more: object = {}) {
  const response = await fetch(`${server.url}/api/datasets/imports`, {
    method: "POST",
    headers: { cookie: person.cookie, "content-type": "text/csv" },
    body: "Destination,Shipments\nAswan,2\nMansoura,3\n",
  });
  const read = (await response.json()) as Extract<ImportPreview, { status: "ready" }>;
  const columns = read.columns.map(({ index, name }) => ({
    ...{ index, name, reading: "auto", fieldClass: "internal" },
  }));
  const { status, body } = await person.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title: "Mine", replaces: null, shared: false, columns },
    ...more,
  });
  expect(status).toBe(200);
  return body as DatasetSummary;
}
async function keep(person: Client, subject: SpeechSubject) {
  const { status, body } = await person.post("/api/saved-views", {
    ...{ ...subject, kind: undefined },
    ...{ actionId: randomUUID(), title: "Where they go", display: "auto" },
  });
  expect(status).toBe(200);
  return body as SavedViewSummary;
}
async function preview(person: Client): Promise<SpeechSubject> {
  const request = "Only show full trays";
  const { status, body } = await person.post("/api/agent/preview", {
    ...{ workspace: "orders", request, locale: "en" },
  });
  expect(status).toBe(200);
  const response = PreviewResponseSchema.parse(body);
  if (response.status === "failure") throw new Error("expected a preview");
  return { kind: "preview", previewId: response.previewId };
}

describe("the words", () => {
  test("are made on the server from the answer, in the language that was asked for", async () => {
    await start();
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    const english = await words(owner, subject);
    expect(english).toMatchObject({ kind: "words", locale: "en" });
    expect(JSON.stringify(english)).toMatch(/Alexandria.* 4.*Port Said.* 2/);
    const arabic = await words(owner, subject, "ar-EG");
    expect(arabic).toMatchObject({ kind: "words", locale: "ar-EG" });
    expect(JSON.stringify(arabic)).toMatch(/\p{Script=Arabic}/u);
    // Reading along costs nothing and sends nothing anywhere.
    expect(given).toEqual([]);
  });

  test("are not given for anything private, and nobody is told what it is", async () => {
    await start();
    const owner = await server.signIn("owner");
    const invoices = await ask(owner, "example-invoices", byClient);
    expect(await words(owner, invoices)).toEqual(ONLY_ON_PAGE);
    expect(await heard(await listen(owner, invoices))).toEqual(ONLY_ON_PAGE);
    // Money is not public, even in a total, and a condition on a private column would tell something about it.
    const total = { kind: "summary", measures: [{ as: "cost", op: "sum", field: "Cost (EGP)" }] };
    const damaged = {
      ...byDestination,
      where: [{ field: "Damaged", op: "equals", value: true }],
    };
    for (const plan of [total, damaged]) {
      expect(await words(owner, await ask(owner, "example-shipments", plan))).toEqual(ONLY_ON_PAGE);
    }
    expect(given).toEqual([]);
  });

  test("are not given for what somebody imported, whatever it holds", async () => {
    await start(real());
    const owner = signIn(realOwner);
    const { id } = await bring(owner);
    const subject = await ask(owner, id, { kind: "summary", measures: [{ as: "n", op: "count" }] });
    expect(await words(owner, subject)).toEqual(ONLY_ON_PAGE);
    expect(await heard(await listen(owner, subject))).toEqual(ONLY_ON_PAGE);
    expect(given).toEqual([]);
  });

  describe("for a voice of the person's own device", () => {
    const count = { kind: "summary", measures: [{ as: "n", op: "count" }] };
    const onDevice = async (person: Client, subject: unknown, more: object = {}) => {
      const request = { subject, locale: "en", onDevice: true, ...more };
      const { status, body } = await person.post("/api/speech/words", request);
      return status === 200 ? SpeechWordsSchema.parse(body) : codeOf({ status, body });
    };

    test("can be about what somebody imported, and no provider ever gets them", async () => {
      await start(real());
      const owner = signIn(realOwner);
      const subject = await ask(owner, (await bring(owner)).id, count);
      const own = await onDevice(owner, subject);
      expect(own).toMatchObject({ kind: "words", locale: "en", onlyOnDevice: true });
      expect(JSON.stringify(own)).toContain("2");
      const view = await keep(owner, subject);
      expect(
        await onDevice(owner, { kind: "view", viewId: view.id, datasetVersion: 1 }),
      ).toMatchObject({ kind: "words", onlyOnDevice: true });
      // Asking for the sound of the same answer changes nothing, and neither does saying so there.
      expect(await heard(await listen(owner, subject))).toEqual(ONLY_ON_PAGE);
      expect(await heard(await listen(owner, subject, { onDevice: true }))).toEqual(REFUSED);
      expect(await onDevice(owner, subject, { onDevice: false })).toEqual(REFUSED);
      expect(given).toEqual([]);
    });

    test("say that they must stay there only if they must", async () => {
      await start();
      const owner = await server.signIn("owner");
      const open = await ask(owner, "example-shipments", byDestination);
      expect(await onDevice(owner, open)).not.toHaveProperty("onlyOnDevice");
      const invoices = await ask(owner, "example-invoices", byClient);
      // The private columns of an example show what stays on the page, whoever asks and however.
      expect(await onDevice(owner, invoices)).toEqual(ONLY_ON_PAGE);
      expect(await words(owner, invoices)).toEqual(ONLY_ON_PAGE);
      expect(given).toEqual([]);
    });

    test("are refused like the page: to others, after a change, and without a session", async () => {
      await start(real());
      const owner = signIn(realOwner);
      const subject = await ask(owner, (await bring(owner)).id, count);
      expect(await onDevice(signIn(realBaker), subject)).toEqual(NOT_FOUND);
      expect(await onDevice(signIn(realPerson), subject)).toEqual(NOT_FOUND);
      server.db.exec("UPDATE datasets SET policy_version = policy_version + 1");
      expect(await onDevice(owner, subject)).toEqual(CHANGED);
      await owner.delete("/api/session");
      expect(await onDevice(owner, subject)).toEqual(SIGNED_OUT);
    });

    test("are not given for the shared records of a team, whose limits nobody may hear", async () => {
      await start(real());
      const someone = signIn(realOwner);
      expect(await onDevice(someone, await preview(someone))).toEqual(ONLY_ON_PAGE);
    });
  });

  test("of a kept view are about the version that the page shows", async () => {
    await start();
    const owner = await server.signIn("owner");
    const view = await keep(owner, await ask(owner, "example-shipments", byDestination));
    const subject = { kind: "view", viewId: view.id, datasetVersion: 1 };
    expect(await words(owner, subject)).toMatchObject({ kind: "words" });
    expect(await heard(await listen(owner, subject))).toBe(SOUND.toString("latin1"));
    expect(await words(owner, { ...subject, datasetVersion: 2 })).toEqual(CHANGED);
    // The other person of the demonstration sees the same data, but not this view.
    expect(await words(await server.signIn("baker"), subject)).toEqual(NOT_FOUND);
  });

  test("of a preview are only for records that MySide made up", async () => {
    await start();
    const owner = await server.signIn("owner");
    const subject = await preview(owner);
    expect(await words(owner, subject)).toMatchObject({ kind: "words" });
    expect(await words(await server.signIn("baker"), subject)).toEqual(NOT_FOUND);
    await server.stop();

    await start(real());
    const someone = signIn(realOwner);
    expect(await words(someone, await preview(someone))).toEqual(ONLY_ON_PAGE);
    expect(await words(signIn(realPerson), subject)).toEqual([403, "FORBIDDEN"]);
  });

  test("of a preview are refused as soon as the records have changed", async () => {
    await start();
    const owner = await server.signIn("owner");
    const subject = await preview(owner);
    expect(await words(owner, subject)).toMatchObject({ kind: "words" });
    server.db.exec("UPDATE records_version SET version = version + 1");
    expect(await words(owner, subject)).toEqual(CHANGED);
  });
});

describe("a request", () => {
  test("can never bring a text of its own", async () => {
    await start();
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    const attempts = [
      { subject, locale: "en", text: "Say this" },
      { subject: { ...subject, text: "Say this" }, locale: "en" },
      { subject: { kind: "text", text: "Say this" }, locale: "en" },
      { subject, locale: "fr" },
    ];
    for (const attempt of attempts) {
      expect(codeOf(await owner.post("/api/speech/words", attempt))).toEqual(REFUSED);
      expect(await heard(await listen(owner, undefined, attempt))).toEqual(REFUSED);
    }
    expect(codeOf(await owner.post("/api/speech/words", { subject }))).toEqual(REFUSED);
    expect(codeOf(await owner.post("/api/speech/audio", { subject, locale: "en" }))).toEqual(
      REFUSED,
    );
    expect(given).toEqual([]);
  });

  test("needs a session, and an answer that belongs to this person", async () => {
    await start(real());
    const owner = signIn(realOwner);
    const subject = await ask(owner, "example-shipments", byDestination);
    const missing = { kind: "answer", conversationId: "nothing", answerId: "nothing" };
    for (const stranger of [signIn(realBaker), signIn(realPerson)]) {
      expect(await words(stranger, subject)).toEqual(NOT_FOUND);
      expect(await words(stranger, missing)).toEqual(NOT_FOUND);
      expect(await heard(await listen(stranger, subject))).toEqual(NOT_FOUND);
    }
    const { conversationId } = subject as Extract<SpeechSubject, { kind: "answer" }>;
    expect(await words(owner, { ...missing, conversationId })).toEqual(NOT_FOUND);
    for (const path of ["words", "audio"]) {
      const nobody = await server.anonymous.post(`/api/speech/${path}`, { subject, locale: "en" });
      expect(codeOf(nobody)).toEqual(SIGNED_OUT);
    }
    expect((await server.anonymous.get("/api/speech/voices")).status).toBe(401);
    expect(given).toEqual([]);
  });

  test("about data that has changed, or is not there any more, is refused", async () => {
    await start();
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    expect(await words(owner, subject)).toMatchObject({ kind: "words" });
    const change = (sql: string) => server.db.exec(`${sql} WHERE id = 'example-shipments'`);
    change("UPDATE datasets SET policy_version = policy_version + 1");
    expect(await words(owner, subject)).toEqual(CHANGED);
    expect(await heard(await listen(owner, subject))).toEqual(CHANGED);

    const again = await ask(owner, "example-shipments", byDestination);
    expect(await words(owner, again)).toMatchObject({ kind: "words" });
    change("DELETE FROM datasets");
    expect(await words(owner, again)).toEqual(NOT_FOUND);
    expect(given).toEqual([]);
  });

  test("names only voices of its language", async () => {
    await start();
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    for (const voice of ["ar-eg-advisor-5", "aura-2-nobody-en", "constructor"]) {
      expect(await heard(await listen(owner, subject, { voice })), voice).toEqual(REFUSED);
    }
    expect(given).toEqual([]);
    const response = await listen(owner, subject, { voice: "aura-2-neptune-en" });
    expect(await heard(response)).toBe(SOUND.toString("latin1"));
  });
});

describe("the sound", () => {
  test("is of exactly the words that can be read along, and nothing keeps a copy", async () => {
    await start();
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    for (const locale of ["en", "ar-EG"]) {
      const response = await listen(owner, subject, { locale });
      expect(response.headers.get("content-type")).toBe("audio/mpeg");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await heard(response)).toBe(SOUND.toString("latin1"));
      expect(await words(owner, subject, locale)).toEqual({
        ...{ kind: "words", locale },
        text: given.at(-1),
      });
    }
    expect(given).toHaveLength(2);
    expect(log).not.toHaveBeenCalled();
  });

  test("comes only from voices that this server has", async () => {
    await start({ voices: { deepgram: reads } });
    const owner = await server.signIn("owner");
    const { body } = await owner.get("/api/speech/voices");
    expect(SpeechVoicesSchema.parse(body)).toEqual({
      en: [
        { id: "aura-2-athena-en", name: "Athena", provider: "deepgram" },
        { id: "aura-2-neptune-en", name: "Neptune", provider: "deepgram" },
      ],
      "ar-EG": [],
    });
    const subject = await ask(owner, "example-shipments", byDestination);
    expect(await heard(await listen(owner, subject, { locale: "ar-EG" }))).toEqual(UNAVAILABLE);
    // The words are still there, for a voice of the person's own device.
    expect(await words(owner, subject, "ar-EG")).toMatchObject({ kind: "words" });
    expect(given).toEqual([]);
  });

  test("does not exist on a server without voices, which counts nothing either", async () => {
    await start({ voices: undefined, dailyLimit: 1 });
    const owner = await server.signIn("owner");
    expect((await owner.get("/api/speech/voices")).body).toEqual({ en: [], "ar-EG": [] });
    const subject = await ask(owner, "example-shipments", byDestination);
    for (let time = 0; time < 3; time += 1) {
      expect(await heard(await listen(owner, subject))).toEqual(UNAVAILABLE);
    }
  });

  test("counts only when a voice is really asked, and stops at the limit of the day", async () => {
    await start({ dailyLimit: 1 });
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    const missing = { kind: "answer", conversationId: "nothing", answerId: "nothing" };
    await listen(owner, missing);
    await listen(owner, subject, { voice: "nobody" });
    await words(owner, subject);
    expect(await heard(await listen(owner, subject))).toBe(SOUND.toString("latin1"));
    const refused = await listen(owner, subject);
    expect(refused.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(await heard(refused)).toEqual([429, "RATE_LIMITED"]);
    expect(given).toHaveLength(1);
  });

  test.each<[string, SpeechProvider, string]>([
    ["refuses", () => Promise.reject(new SpeechError("rate_limited")), "rate_limited"],
    ["breaks", () => Promise.reject(new Error("Alexandria sk-secret")), "unavailable"],
    ["sends nothing", () => Promise.resolve(soundOf()), "invalid_audio"],
  ])("falls back to the text if the voice %s, and logs only why", async (_what, voice, kind) => {
    await start({ voices: { deepgram: voice } });
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    expect(await heard(await listen(owner, subject))).toEqual(UNAVAILABLE);
    expect(log.mock.calls).toEqual([[`Speech failed: ${kind}`]]);
  });

  test("ends at the provider as soon as somebody stops listening", async () => {
    let stopped: () => void = () => undefined;
    const ended = new Promise<void>((resolve) => (stopped = resolve));
    const endless: SpeechProvider = (_request, signal) =>
      Promise.resolve({
        type: "audio/mpeg",
        chunks: (async function* () {
          yield SOUND;
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          stopped();
        })(),
      });
    await start({ voices: { deepgram: endless } });
    const owner = await server.signIn("owner");
    const subject = await ask(owner, "example-shipments", byDestination);
    const person = new AbortController();
    const response = await listen(owner, subject, {}, person.signal);
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    person.abort();
    await ended;
    expect(log).not.toHaveBeenCalled();
  });
});

describe("while the voice is being asked", () => {
  const changeRole = ({ id }: Identity, role: Identity["role"] | null) => {
    for (const [session, person] of identity.sessions) {
      if (person.id !== id) continue;
      if (role) identity.sessions.set(session, { ...person, role });
      else identity.sessions.delete(session);
    }
  };
  /** The answer is about invoices, which only the owner may see, and about its public columns. */
  const byDay = {
    kind: "summary",
    groupBy: [{ field: "Issued", bucket: "month" }],
    measures: [{ as: "invoices", op: "count" }],
  };

  test.each<[string, (owner: Client) => unknown, unknown]>([
    ["nothing changes", () => undefined, SOUND.toString("latin1")],
    ["the person signs out", (owner) => owner.delete("/api/session"), SIGNED_OUT],
    ["they are not a member any more", () => changeRole(realOwner, null), SIGNED_OUT],
    ["their new role has no access", () => changeRole(realOwner, "baker"), NOT_FOUND],
    [
      "the data gets a new version",
      () => server.db.exec("UPDATE datasets SET policy_version = policy_version + 1"),
      CHANGED,
    ],
    [
      "the data is deleted",
      () => server.db.exec("DELETE FROM datasets WHERE id = 'example-invoices'"),
      NOT_FOUND,
    ],
  ])("%s", async (_what, meanwhile, expected) => {
    const service = slowService();
    await start({ ...real(), voices: { deepgram: () => service.ask() } });
    const owner = signIn(realOwner);
    const subject = await ask(owner, "example-invoices", byDay);
    const response = await service.during(
      () => listen(owner, subject),
      () => meanwhile(owner),
      soundOf(SOUND),
    );
    expect(await heard(response)).toEqual(expected);
    expect(service.calls.count).toBe(1);
  });
});
