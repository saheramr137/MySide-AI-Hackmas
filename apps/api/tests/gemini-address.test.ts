import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  createServer,
  type IncomingHttpHeaders,
  type RequestListener,
  type Server,
} from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { inspect } from "node:util";
import type { PreviewRequest } from "@myside/contracts";
import { bakeryOrders, DEMO_CLOCK, genericTasks } from "@myside/contracts/fixtures";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createGeminiModel, type GeminiOptions } from "../src/integrations/gemini/gemini-model.js";
import { runViewAgent } from "../src/modules/agent/view-agent.js";
import type { FailureTrace } from "../src/modules/agent/workflow.js";

/*
 * Where the real SDK really sends a request, with the key and what a person has asked. `env.test.ts` says which addresses are
 * accepted. Everything here runs behind a guard that refuses to leave this machine, so that a mistake cannot reach Google.
 */

const KEY = "synthetic-key-1234";
const QUESTION = "Only show full trays, privately";
const GOOGLE = "https://generativelanguage.googleapis.com";
const CONNECTOR = "http://sprite.internal/v1/gateway/gemini/conn_1";
const CALL = "models/gemini-3.5-flash-lite:generateContent";
const answer = {
  candidates: [
    {
      content: {
        role: "model",
        parts: [{ functionCall: { name: "decline", args: { reason: "not_supported" } } }],
      },
    },
  ],
};

interface Seen {
  path: string;
  headers: IncomingHttpHeaders;
  body: string;
}
/** A server that keeps what it was sent. */
async function listen(reply: RequestListener) {
  const seen: Seen[] = [];
  const server = createServer((req, res) => {
    void buffer(req).then((body) => {
      seen.push({ path: req.url ?? "", headers: req.headers, body: body.toString() });
      reply(req, res);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}
const answering: RequestListener = (_req, res) => {
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(answer));
};

let servers: Server[];
beforeEach(() => void (servers = []));
afterEach(() => {
  for (const server of servers) {
    server.close();
    server.closeAllConnections();
  }
  vi.unstubAllEnvs();
});

/** Asks the real agent, SDK and adapter once. */
async function ask(options: Partial<GeminiOptions>) {
  const model = createGeminiModel({ apiKey: KEY, ...options });
  const failures: FailureTrace[] = [];
  const error: unknown = await runViewAgent(
    model,
    { workspace: "orders", request: QUESTION, locale: "en" } satisfies PreviewRequest,
    {
      role: "baker",
      currentView: null,
      situation: { tasks: genericTasks, orders: bakeryOrders, clock: DEMO_CLOCK, ovenCapacity: 6 },
    },
    {
      budget: { modelCalls: 6, toolCalls: 10, timeoutMs: 5_000 },
      traceFailure: (failure) => failures.push(failure),
    },
  ).then(
    () => null,
    (reason: unknown) => reason,
  );
  return { error, failures };
}
/** Instead of the network: where it would have gone. */
function recorder() {
  const urls: string[] = [];
  const fetch: typeof globalThis.fetch = (url) => {
    urls.push(url instanceof Request ? url.url : url.toString());
    return Promise.resolve(Response.json(answer));
  };
  return { urls, fetch };
}

describe("the address that the SDK comes to", () => {
  test("is the one that was checked, and never one that it finds in the environment itself", async () => {
    vi.stubEnv("GOOGLE_GEMINI_BASE_URL", "https://attacker.example");
    vi.stubEnv("GOOGLE_GENAI_API_VERSION", "../../elsewhere");
    vi.stubEnv("GOOGLE_VERTEX_BASE_URL", "https://attacker.example");
    vi.stubEnv("GOOGLE_GENAI_USE_VERTEXAI", "true");
    vi.stubEnv("GOOGLE_GENAI_USE_ENTERPRISE", "true");
    vi.stubEnv("GOOGLE_API_KEY", "another-key");
    const { urls, fetch } = recorder();
    expect((await ask({ fetch })).error).toBeNull();
    expect((await ask({ fetch, baseUrl: CONNECTOR, apiVersion: "v1beta" })).error).toBeNull();
    expect(urls).toEqual([`${GOOGLE}/v1/${CALL}`, `${CONNECTOR}/v1beta/${CALL}`]);
  });

  test.each<[string, Partial<GeminiOptions>]>([
    ["the version leaves the connection", { apiVersion: "../../box/conn_2" }],
    ["the version is a question", { apiVersion: "v1beta?to=elsewhere&" }],
    ["the version ends the path", { apiVersion: "v1beta#" }],
    ["the address turns the path into a question", { baseUrl: `${GOOGLE}?` }],
    ["the address ends before the path", { baseUrl: `${GOOGLE}#` }],
    ["the address has a name in it", { baseUrl: `${GOOGLE}@attacker.example` }],
    ["the model leaves the connection", { model: "%2e%2e/%2e%2e/box/conn_2" }],
    ["the model is a question", { model: "gemini?to=elsewhere" }],
  ])("is looked at again before anything is sent: %s", async (_what, options) => {
    const { urls, fetch } = recorder();
    const { error, failures } = await ask({
      ...{ fetch, baseUrl: CONNECTOR, apiVersion: "v1beta" },
      ...options,
    });
    expect(urls).toEqual([]);
    expect(error).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    // Asking again would not help.
    expect(failures).toMatchObject([{ kind: "unknown", attempt: 1, waitMs: null }]);
    expect(inspect([error, failures], { depth: 9 })).not.toMatch(
      /synthetic|privately|sprite\.internal|conn_|googleapis|attacker/,
    );
  });
});

describe("a redirect", () => {
  /** The real network, but only on this machine. */
  const local: typeof globalThis.fetch = (url, init) => {
    const { hostname } = new URL(url instanceof Request ? url.url : url);
    if (hostname !== "127.0.0.1") throw new Error("a test must not leave this machine");
    return globalThis.fetch(url, init);
  };

  test("is not needed: an answer arrives, with the key only where it belongs", async () => {
    const gemini = await listen(answering);
    expect((await ask({ fetch: local, baseUrl: gemini.url })).error).toBeNull();
    expect(gemini.seen).toHaveLength(1);
    expect(gemini.seen[0]).toMatchObject({
      path: `/v1/${CALL}`,
      headers: { "x-goog-api-key": KEY },
    });
    expect(gemini.seen[0]?.body).toContain(QUESTION);
    expect(gemini.seen[0]?.body).not.toContain(KEY);
  });

  test.each([301, 302, 303, 307, 308])(
    "with status %i takes neither the key nor the question elsewhere, and is not tried again",
    async (status) => {
      const elsewhere = await listen(answering);
      for (const to of [`${elsewhere.url}/v1/${CALL}?private=detail`, "/another/path"]) {
        const gemini = await listen((_req, res) => {
          res.writeHead(status, { location: to }).end(`Moved to ${to}`);
        });
        // What the SDK reads itself, so that this says the same about a version that leaves it to the SDK.
        vi.stubEnv("GOOGLE_GEMINI_BASE_URL", gemini.url);
        const { error, failures } = await ask({ fetch: local, baseUrl: gemini.url });
        expect(elsewhere.seen).toEqual([]);
        expect(gemini.seen.map(({ path }) => path)).toEqual([`/v1/${CALL}`]);
        expect(error).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
        expect(failures).toMatchObject([{ kind: "unknown", status, attempt: 1, waitMs: null }]);
        expect(inspect([error, failures], { depth: 9 })).not.toMatch(
          /synthetic|privately|private=|127\.0\.0\.1/,
        );
      }
    },
  );
});

describe("the server", () => {
  /** Loaded before the server, which would otherwise call Google if the address were lost on the way. */
  const ONLY_LOCAL = `data:text/javascript,${encodeURIComponent(`
    const { fetch } = globalThis;
    globalThis.fetch = (url, init) => {
      if (new URL(url).hostname === "127.0.0.1") return fetch(url, init);
      console.error("LEFT THIS MACHINE");
      throw new Error("refused");
    };`)}`;

  /** The program as it is started, with these settings and none of the developer's own. */
  async function start(settings: Record<string, string>) {
    const free = createServer().listen(0, "127.0.0.1");
    await once(free, "listening");
    const port = (free.address() as AddressInfo).port;
    await new Promise((resolve) => free.close(resolve));
    const { PATH, SystemRoot, TEMP, TMPDIR } = process.env;
    const server = spawn(
      process.execPath,
      ["--import", ONLY_LOCAL, "--import", "tsx", "src/server.ts"],
      {
        cwd: join(import.meta.dirname, ".."),
        env: {
          ...{ PATH, SystemRoot, TEMP, TMPDIR },
          ...{ HOST: "127.0.0.1", PORT: String(port), DATABASE_PATH: ":memory:" },
          ...settings,
        },
      },
    );
    let said = "";
    const exited = once(server, "close").then(([code]) => code as number | null);
    const listening = new Promise<"listening">((resolve) => {
      for (const stream of [server.stdout, server.stderr]) {
        stream.on("data", (part: Buffer) => {
          said += part.toString();
          if (said.includes("listening on")) resolve("listening");
        });
      }
    });
    const outcome = await Promise.race([exited, listening]);
    return {
      outcome,
      url: `http://127.0.0.1:${port}`,
      said: () => said,
      stop: async () => {
        server.kill();
        await exited;
      },
    };
  }
  /** As a signed-in baker of the demonstration. */
  async function preview(url: string) {
    const headers = { "content-type": "application/json" };
    const signedIn = await fetch(`${url}/api/session`, {
      ...{ method: "POST", headers, body: JSON.stringify({ userId: "user-baker" }) },
    });
    const cookie = signedIn.headers.get("set-cookie")?.split(";")[0] ?? "";
    const response = await fetch(`${url}/api/agent/preview`, {
      ...{ method: "POST", headers: { ...headers, cookie } },
      body: JSON.stringify({ workspace: "orders", request: QUESTION, locale: "en" }),
    });
    return await response.json();
  }
  const options = { timeout: 30_000 };

  test("asks only the address in its settings, with the version in them", options, async () => {
    const gemini = await listen(answering);
    const server = await start({
      GEMINI_API_KEY: KEY,
      GOOGLE_GEMINI_BASE_URL: `${gemini.url}/v1/gateway/gemini/conn_1`,
      GOOGLE_GENAI_API_VERSION: "v1beta",
    });
    try {
      expect(server.outcome).toBe("listening");
      await preview(server.url);
      expect(gemini.seen.map(({ path }) => path)).toEqual([
        `/v1/gateway/gemini/conn_1/v1beta/${CALL}`,
      ]);
      expect(gemini.seen[0]?.headers["x-goog-api-key"]).toBe(KEY);
      expect(server.said()).not.toMatch(/LEFT|synthetic|privately|conn_1/);
    } finally {
      await server.stop();
    }
  });

  test.each<[string, Record<string, string>]>([
    ["in production", { NODE_ENV: "production" }],
    ["for other machines", { HOST: "0.0.0.0" }],
    ["in production, without a key", { NODE_ENV: "production", GEMINI_API_KEY: "" }],
  ])("does not start with an address that is not trusted %s", options, async (_what, more) => {
    const untrusted = await listen(answering);
    const server = await start({
      GEMINI_API_KEY: KEY,
      GOOGLE_GEMINI_BASE_URL: `${untrusted.url}/private-path`,
      ...more,
    });
    await server.stop();
    expect(server.outcome).toBe(1);
    expect(untrusted.seen).toEqual([]);
    expect(server.said()).toContain("Invalid environment variables: GOOGLE_GEMINI_BASE_URL");
    expect(server.said()).not.toMatch(/LEFT|synthetic|private-path|127\.0\.0\.1/);
  });

  test(
    "starts in production with the address of a connector, and asks nobody yet",
    options,
    async () => {
      const server = await start({
        ...{ NODE_ENV: "production", GEMINI_API_KEY: "placeholder" },
        ...{ GOOGLE_GEMINI_BASE_URL: CONNECTOR, GOOGLE_GENAI_API_VERSION: "v1beta" },
      });
      expect((await fetch(`${server.url}/api/health`)).status).toBe(200);
      await server.stop();
      expect(server.outcome).toBe("listening");
      expect(server.said()).not.toMatch(/LEFT|sprite\.internal|Only set phrases/);
    },
  );

  test("without a key understands set phrases, and asks nobody", options, async () => {
    const gemini = await listen(answering);
    const server = await start({ GEMINI_API_KEY: "", GOOGLE_GEMINI_BASE_URL: gemini.url });
    try {
      await preview(server.url);
      expect(server.said()).toMatch(/Only set phrases are understood/);
      expect(server.said()).not.toMatch(/LEFT/);
      expect(gemini.seen).toEqual([]);
    } finally {
      await server.stop();
    }
  });
});
