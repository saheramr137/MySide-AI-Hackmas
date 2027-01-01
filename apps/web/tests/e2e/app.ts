import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import type { DemoRole } from "@myside/contracts";
import { expect, test as base, type BrowserContext } from "@playwright/test";
import { apiPort, vitePort } from "./ports";
import { startFakeBox, type FakeBox } from "../../../api/tests/fake-box";
import { startProviders, type Providers } from "./providers";

export { expect } from "@playwright/test";

export interface AppOptions {
  /** How the web app is served: by Vite, which passes /api on, or built and served by the API. */
  served: "dev-proxy" | "production";
  /** Who is signed in when a test starts. */
  as: DemoRole | null;
  /** Whether the agent has a model. Without one it understands set phrases. */
  hasModel: boolean;
  /** Whether recordings can become text. */
  hasSpeech: boolean;
  /** Which providers may read aloud, such as "deepgram,gemini". Gemini also needs `hasModel`. */
  voices: string;
  /** How many requests to the model are left for today. Empty: as many as usual. */
  dailyLimit: string;
  /** Whether visitors can have a demonstration of their own. */
  visitorDemos: boolean;
  /** Whether real accounts can sign in and Box is connected. Both are stand-ins, and demo accounts then do not exist. */
  hasBox: boolean;
  /**
   * Whom the stand-in for WorkOS signs in. With "new", people choose on its page, and nothing is there before. With "open", they
   * need no invitation either.
   */
  account: "owner" | "personal" | "new" | "open";
}

export const signIn = (context: BrowserContext, role: DemoRole) =>
  context.request.post("/api/session", { data: { userId: `user-${role}` } });

const SERVER = join(import.meta.dirname, "../../../api/dist/server.js");
/** The same app with a stand-in for WorkOS, which signs somebody in without a page of its own. */
const SERVER_WITH_ACCOUNTS = join(
  import.meta.dirname,
  "../../../api/tests/server-with-accounts.ts",
);

/** Starts the real API with a new database for each test, and signs a person in. */
export const test = base.extend<AppOptions & { api: void; providers: Providers; box: FakeBox }>({
  served: ["production", { option: true }],
  as: ["owner", { option: true }],
  hasModel: [false, { option: true }],
  hasSpeech: [false, { option: true }],
  voices: ["", { option: true }],
  dailyLimit: ["", { option: true }],
  visitorDemos: [false, { option: true }],
  hasBox: [false, { option: true }],
  account: ["owner", { option: true }],

  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring
  box: async ({}, use) => {
    const box = await startFakeBox();
    await use(box);
    box.stop();
  },

  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring
  providers: async ({}, use) => {
    const providers = await startProviders();
    await use(providers);
    providers.stop();
  },

  baseURL: async ({ served }, use, { parallelIndex }) => {
    const port = served === "production" ? apiPort(parallelIndex) : vitePort(parallelIndex);
    await use(`http://127.0.0.1:${port}`);
  },

  api: [
    async (
      {
        hasModel,
        hasSpeech,
        voices,
        dailyLimit,
        visitorDemos,
        hasBox,
        account,
        box,
        providers,
        baseURL,
      },
      use,
      { parallelIndex },
    ) => {
      const port = String(apiPort(parallelIndex));
      const program = hasBox ? ["--import", "tsx", SERVER_WITH_ACCOUNTS] : [SERVER];
      const server = spawn(
        process.execPath,
        ["--disable-warning=ExperimentalWarning", ...program],
        {
          cwd: join(import.meta.dirname, "../../../api"),
          env: {
            ...process.env,
            ...{ HOST: "127.0.0.1", PORT: port, DATABASE_PATH: ":memory:" },
            // As on a Sprite: a placeholder instead of a key, and the address of a gateway.
            GEMINI_API_KEY: hasModel ? "placeholder" : "",
            GOOGLE_GEMINI_BASE_URL: providers.url,
            DEEPGRAM_API_KEY: "",
            DEEPGRAM_CONNECTOR_URL: hasSpeech || voices !== "" ? providers.url : "",
            SPEECH_OUTPUT: voices,
            ...(hasBox && { FAKE_BOX_URL: box.baseUrl, ACCOUNT: account, APP_URL: baseURL ?? "" }),
            DAILY_REQUEST_LIMIT: dailyLimit,
            VISITOR_DEMOS: visitorDemos ? "5" : "",
          },
          stdio: ["ignore", "pipe", "inherit"],
        },
      );
      const exited = once(server, "exit");
      const started = await Promise.race([
        once(server.stdout, "data").then(() => true),
        exited.then(() => false),
      ]);
      if (!started) throw new Error(`The API did not start on port ${port}`);
      await use();
      server.kill();
      await exited;
    },
    { auto: true },
  ],

  // Playwright sets up `api` first, because it is automatic.
  context: async ({ context, as }, use) => {
    if (as) await signIn(context, as);
    // Whatever a test does, the content policy that the server sends must allow all of the app.
    const blocked: string[] = [];
    context.on("console", (message) => {
      if (message.text().includes("Content Security Policy")) blocked.push(message.text());
    });
    await use(context);
    expect(blocked).toEqual([]);
  },
});
