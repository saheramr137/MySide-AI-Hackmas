import { expect, test } from "vitest";
import { allowsDemoSignIn, isLoopback, loadEnv } from "../src/config/env.js";

test("reads the Gemini settings, and treats empty ones as unset", () => {
  const { GEMINI_API_KEY, GEMINI_MODEL } = loadEnv({ GEMINI_API_KEY: " key ", GEMINI_MODEL: "m" });
  expect([GEMINI_API_KEY, GEMINI_MODEL]).toEqual(["key", "m"]);
  expect(loadEnv({ GEMINI_API_KEY: "", GEMINI_MODEL: "" }).GEMINI_API_KEY).toBeUndefined();
});

test("applies defaults when variables are missing or empty", () => {
  expect(loadEnv({})).toMatchObject({ HOST: "127.0.0.1", PORT: 3000 });
  expect(loadEnv({ HOST: "", PORT: "" })).toMatchObject({ HOST: "127.0.0.1", PORT: 3000 });
});

test("rejects an invalid port by name without echoing its value", () => {
  expect(() => loadEnv({ PORT: "not-a-port" })).toThrow(/^Invalid environment variables: PORT$/);
});

test("only this machine's own addresses count as loopback", () => {
  expect(["127.0.0.1", "localhost", "::1"].every(isLoopback)).toBe(true);
  expect(["0.0.0.0", "::", "10.0.0.4", "localhost.example.com"].some(isLoopback)).toBe(false);
});

const SIGN_IN = {
  APP_URL: "https://myside.example",
  WORKOS_API_KEY: "sk_test_1",
  WORKOS_CLIENT_ID: "client_1",
  WORKOS_COOKIE_PASSWORD: "x".repeat(32),
  WORKOS_ORGANIZATION_ID: "org_1",
};

test("real sign-in is configured completely or not at all", () => {
  expect(loadEnv({}).signIn).toBeNull();
  expect(loadEnv({ APP_URL: "", WORKOS_API_KEY: "" }).signIn).toBeNull();
  expect(loadEnv(SIGN_IN).signIn).toEqual(SIGN_IN);
  for (const name of Object.keys(SIGN_IN)) {
    expect(() => loadEnv({ ...SIGN_IN, [name]: "" })).toThrow(
      new Error(`Invalid environment variables: ${name}`),
    );
  }
  expect(() => loadEnv({ ...SIGN_IN, WORKOS_COOKIE_PASSWORD: "short" })).toThrow(/PASSWORD$/);
});

test.each([
  ["https://myside.example/", true],
  ["http://127.0.0.1:5173", true],
  ["http://myside.example", false],
  ["https://myside.example/app", false],
  ["https://user:secret@myside.example", false],
  ["javascript:alert(1)", false],
  ["myside.example", false],
])("the public address %s is accepted: %s", (APP_URL, accepted) => {
  const load = () => loadEnv({ ...SIGN_IN, APP_URL });
  if (accepted) expect(load().signIn?.APP_URL).toBe(new URL(APP_URL).origin);
  else expect(load).toThrow(new Error("Invalid environment variables: APP_URL"));
});

test("demo accounts need this machine, no production, and no real sign-in", () => {
  expect(allowsDemoSignIn(loadEnv({}))).toBe(true);
  expect(allowsDemoSignIn(loadEnv({ HOST: "0.0.0.0" }))).toBe(false);
  expect(allowsDemoSignIn(loadEnv({ NODE_ENV: "production" }))).toBe(false);
  expect(allowsDemoSignIn(loadEnv(SIGN_IN))).toBe(false);
});

test.each([
  ["http://sprite.internal/v1/gateway/deepgram/conn_1", true],
  ["https://api.sprites.dev/v1/gateway/deepgram/conn_1", true],
  ["http://127.0.0.1:9000", true],
  ["http://api.deepgram.com", false],
  ["http://sprite.internal.example.com", false],
  ["https://user:secret@api.deepgram.com", false],
  ["https://api.sprites.dev/?key=secret", false],
  ["file:///secret", false],
  ["conn_1", false],
])("the connector address %s is accepted: %s", (DEEPGRAM_CONNECTOR_URL, accepted) => {
  const load = () => loadEnv({ DEEPGRAM_CONNECTOR_URL });
  if (accepted) expect(load()).toMatchObject({ DEEPGRAM_CONNECTOR_URL });
  else expect(load).toThrow(new Error("Invalid environment variables: DEEPGRAM_CONNECTOR_URL"));
});

test("speech uses a connector or a key, not both, and neither is required", () => {
  const DEEPGRAM_API_KEY = "x".repeat(40);
  const DEEPGRAM_CONNECTOR_URL = "http://sprite.internal/v1/gateway/deepgram/conn_1";
  expect(loadEnv({ DEEPGRAM_API_KEY })).toMatchObject({ DEEPGRAM_API_KEY });
  expect(loadEnv({ DEEPGRAM_API_KEY: "" }).DEEPGRAM_API_KEY).toBeUndefined();
  expect(() => loadEnv({ DEEPGRAM_API_KEY, DEEPGRAM_CONNECTOR_URL })).toThrow(
    new Error("Invalid environment variables: DEEPGRAM_API_KEY"),
  );
});

test("the daily limit is a number from 0, which stops every request", () => {
  expect(loadEnv({ DAILY_REQUEST_LIMIT: "" }).DAILY_REQUEST_LIMIT).toBeUndefined();
  expect(loadEnv({ DAILY_REQUEST_LIMIT: "0" }).DAILY_REQUEST_LIMIT).toBe(0);
  expect(() => loadEnv({ DAILY_REQUEST_LIMIT: "-1" })).toThrow(/: DAILY_REQUEST_LIMIT$/);
  expect(() => loadEnv({ DAILY_REQUEST_LIMIT: "many" })).toThrow(/: DAILY_REQUEST_LIMIT$/);
});

test("words to listen for are a short list, and unset by default", () => {
  expect(loadEnv({ DEEPGRAM_KEYTERMS: "" }).DEEPGRAM_KEYTERMS).toBeUndefined();
  expect(loadEnv({ DEEPGRAM_KEYTERMS: "صواني, trays,," }).DEEPGRAM_KEYTERMS).toEqual([
    "صواني",
    "trays",
  ]);
  const tooMany = Array.from({ length: 51 }, () => "tray").join();
  expect(() => loadEnv({ DEEPGRAM_KEYTERMS: tooMany })).toThrow(/: DEEPGRAM_KEYTERMS$/);
});

test("Box needs real sign-in, a private address and folders of its own", () => {
  const BOX = {
    BOX_CONNECTOR_URL: "http://sprite.internal/v1/gateway/box/conn_1/2.0",
    BOX_ORDERS_FOLDER_ID: "7001",
  };
  const load = (more: Partial<Record<string, string>>) => loadEnv({ ...SIGN_IN, ...BOX, ...more });
  expect(loadEnv(SIGN_IN).box).toBeNull();
  expect(load({ BOX_REPORTS_FOLDER_ID: "" }).box).toEqual(BOX);
  const reports = {
    BOX_UPLOAD_CONNECTOR_URL: "http://sprite.internal/v1/gateway/box/conn_1/upload",
    BOX_REPORTS_FOLDER_ID: "7002",
  };
  expect(load(reports).box).toEqual({ ...BOX, ...reports });

  expect(() => loadEnv(BOX)).toThrow("Box needs sign-in");
  for (const wrong of [
    { BOX_CONNECTOR_URL: "" },
    { BOX_CONNECTOR_URL: "http://api.box.com/2.0" },
    { BOX_CONNECTOR_URL: "https://user:secret@api.box.com/2.0" },
    { BOX_ORDERS_FOLDER_ID: "" },
    // The folder that holds everything.
    { BOX_ORDERS_FOLDER_ID: "0" },
    { BOX_ORDERS_FOLDER_ID: "../users" },
    { BOX_REPORTS_FOLDER_ID: "7002" },
    { ...reports, BOX_REPORTS_FOLDER_ID: "7001" },
    { ...reports, BOX_REPORTS_FOLDER_ID: "" },
  ]) {
    const attempt = () => load(wrong);
    expect(attempt, JSON.stringify(wrong)).toThrow(/^Invalid environment variables: BOX_/);
    expect(attempt).not.toThrow(/secret/);
  }
});
