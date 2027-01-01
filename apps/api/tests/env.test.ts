import { describe, expect, test } from "vitest";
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

const GOOGLE = "https://generativelanguage.googleapis.com";
const CONNECTOR = "http://sprite.internal/v1/gateway/gemini/conn_gh789abc012";
const production = { NODE_ENV: "production", HOST: "0.0.0.0", GEMINI_API_KEY: "secret-key" };

describe("where requests to Gemini go", () => {
  const WRONG = new Error("Invalid environment variables: GOOGLE_GEMINI_BASE_URL");
  const load = (GOOGLE_GEMINI_BASE_URL: string, more: object = {}) =>
    loadEnv({ GOOGLE_GEMINI_BASE_URL, ...more }).GOOGLE_GEMINI_BASE_URL;

  test("to Google itself, if nothing is set", () => {
    expect(loadEnv(production).GOOGLE_GEMINI_BASE_URL).toBeUndefined();
    expect(load("", production)).toBeUndefined();
  });

  test.each([
    [GOOGLE, GOOGLE],
    [`${GOOGLE}/`, GOOGLE],
    [CONNECTOR, CONNECTOR],
    [`${CONNECTOR}/`, CONNECTOR],
    [` ${CONNECTOR} `, CONNECTOR],
    // Sprites 1.
    [
      "https://api.sprites.dev/v1/gateway/gemini/conn_1",
      "https://api.sprites.dev/v1/gateway/gemini/conn_1",
    ],
  ])("to %j, in production and on a developer's machine", (address, expected) => {
    expect(load(address, production)).toBe(expected);
    expect(load(address)).toBe(expected);
  });

  test.each([
    // Somebody else, or something that only looks like one of them.
    "https://attacker.example",
    `${GOOGLE}.attacker.example`,
    "https://attacker.example/generativelanguage.googleapis.com",
    "https://notgenerativelanguage.googleapis.com",
    "https://aiplatform.googleapis.com",
    "https://sprite.internal.attacker.example/v1/gateway/gemini/conn_1",
    "https://attacker.example/v1/gateway/gemini/conn_1",
    // Another protocol or port.
    "http://generativelanguage.googleapis.com",
    `${GOOGLE}:8443`,
    "https://sprite.internal/v1/gateway/gemini/conn_1",
    "http://sprite.internal:8080/v1/gateway/gemini/conn_1",
    "http://api.sprites.dev/v1/gateway/gemini/conn_1",
    "ftp://generativelanguage.googleapis.com",
    "file:///secret",
    "javascript:alert(1)",
    // Another path: another provider, no connection, or more than one.
    `${GOOGLE}/v1beta`,
    "http://sprite.internal",
    "http://sprite.internal/v1/gateway/gemini",
    "http://sprite.internal/v1/gateway/gemini/",
    "http://sprite.internal/v1/gateway/box/conn_1",
    `${CONNECTOR}/v1beta`,
    `${CONNECTOR}/../../box/conn_2`,
    `${CONNECTOR}/%2e%2e/%2e%2e/box/conn_2`,
    "http://sprite.internal/v1/gateway/gemini/conn_1%2f..",
    "http://sprite.internal/v1/gateway/gemini/..",
    `${CONNECTOR}//`,
    // A name, a password, a question or a fragment. The SDK appends its path as text, so an empty one counts too.
    "https://user:secret@generativelanguage.googleapis.com",
    "https://secret@generativelanguage.googleapis.com",
    `https://generativelanguage.googleapis.com@attacker.example`,
    `${GOOGLE}?key=secret`,
    `${GOOGLE}?`,
    `${GOOGLE}/?`,
    `${GOOGLE}#secret`,
    `${GOOGLE}#`,
    `${CONNECTOR}?`,
    // Read differently from how it is written.
    `${GOOGLE}:443`,
    "HTTPS://GenerativeLanguage.googleapis.com",
    "https:generativelanguage.googleapis.com",
    "https:\\\\generativelanguage.googleapis.com",
    "https://attacker.example\\@generativelanguage.googleapis.com",
    "https://generativelanguage.googleapis.com.",
    "https://generativelanguage.google\tapis.com",
    "https://generativelanguage。googleapis。com",
    `${GOOGLE},https://attacker.example`,
    "conn_1",
  ])("never to %j", (address) => {
    expect(() => load(address, production)).toThrow(WRONG);
    expect(() => load(address)).toThrow(WRONG);
    // Also while there is no key: it would count as soon as there is one.
    expect(() => load(address, { ...production, GEMINI_API_KEY: "" })).toThrow(WRONG);
  });

  test("to a stand-in only from a server that only this machine can reach, and never in production", () => {
    for (const standIn of [
      "http://127.0.0.1:9000",
      "http://localhost:9000",
      "http://127.0.0.1:9000/v1/gateway/gemini/conn_1",
    ]) {
      expect(load(standIn)).toBe(standIn);
      expect(load(standIn, { NODE_ENV: "test", HOST: "localhost" })).toBe(standIn);
      expect(() => load(standIn, { NODE_ENV: "production" })).toThrow(WRONG);
      expect(() => load(standIn, { HOST: "0.0.0.0" })).toThrow(WRONG);
    }
  });

  test.each([
    "https://127.0.0.1:9000",
    "http://127.0.0.1:9000/v1beta",
    "http://127.0.0.1:9000/?",
    "http://secret@127.0.0.1:9000",
    "http://2130706433:9000",
    "http://0x7f.1:9000",
    "http://127.0.0.1.attacker.example:9000",
    "http://10.0.0.4:9000",
    "http://169.254.169.254",
    "http://0.0.0.0:9000",
  ])("%j is no stand-in", (address) => {
    expect(() => load(address)).toThrow(WRONG);
  });

  test("with one of the two versions in use, because the version is a part of the address", () => {
    const version = (GOOGLE_GENAI_API_VERSION: string) =>
      loadEnv({ ...production, GOOGLE_GENAI_API_VERSION }).GOOGLE_GENAI_API_VERSION;
    expect(version("")).toBeUndefined();
    expect([version("v1"), version("v1beta"), version(" v1beta ")]).toEqual([
      ...["v1", "v1beta", "v1beta"],
    ]);
    for (const wrong of [
      ...["../../box/conn_2", "v1beta/../../../box/conn_2", "%2e%2e/%2e%2e/box/conn_2"],
      ...["v1beta/", "v1beta?key=secret", "v1beta#", "/v1beta", "V1", "v1\\..", "secret"],
    ]) {
      expect(() => version(wrong), wrong).toThrow(
        new Error("Invalid environment variables: GOOGLE_GENAI_API_VERSION"),
      );
    }
  });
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

test("reads aloud only through the providers that are named and can be asked", () => {
  const gemini = { GEMINI_API_KEY: "a-key-that-is-not-real" };
  const deepgram = { DEEPGRAM_API_KEY: "a-key-that-is-not-real" };
  // Having a key is not enough: a voice can cost money.
  expect(loadEnv({ ...gemini, ...deepgram }).SPEECH_OUTPUT).toEqual([]);
  expect(loadEnv({ SPEECH_OUTPUT: "" }).SPEECH_OUTPUT).toEqual([]);
  const both = { ...gemini, ...deepgram, SPEECH_OUTPUT: " Deepgram, gemini,deepgram " };
  expect(loadEnv(both).SPEECH_OUTPUT).toEqual(["deepgram", "gemini"]);

  for (const wrong of [
    { SPEECH_OUTPUT: "deepgram" },
    { SPEECH_OUTPUT: "gemini" },
    { ...gemini, SPEECH_OUTPUT: "gemini,deepgram" },
    { ...gemini, SPEECH_OUTPUT: "somebody" },
  ]) {
    expect(() => loadEnv(wrong), JSON.stringify(wrong)).toThrow(
      "Invalid environment variables: SPEECH_OUTPUT",
    );
  }
});

test("hosted registration needs real sign-in and a deliberately chosen database", () => {
  const registration = { ...SIGN_IN, WORKOS_SIGN_UP: "1", DATABASE_PATH: "real.db" };
  expect(loadEnv(SIGN_IN).WORKOS_SIGN_UP).toBe("0");
  expect(loadEnv(registration).WORKOS_SIGN_UP).toBe("1");
  expect(() => loadEnv({ WORKOS_SIGN_UP: "1" })).toThrow("WORKOS_SIGN_UP");
  expect(() => loadEnv({ ...registration, DATABASE_PATH: "" })).toThrow("DATABASE_PATH");
  expect(() => loadEnv({ ...registration, WORKOS_SIGN_UP: "maybe" })).toThrow("WORKOS_SIGN_UP");
});

test("registration without an invitation is chosen in so many words, and has a limit", () => {
  const open = { ...SIGN_IN, WORKOS_SIGN_UP: "open", DATABASE_PATH: "real.db" };
  expect(loadEnv(open).WORKOS_SIGN_UP).toBe("open");
  expect(loadEnv(open).PERSONAL_ACCOUNTS).toBeUndefined();
  expect(loadEnv({ ...open, PERSONAL_ACCOUNTS: "0" }).PERSONAL_ACCOUNTS).toBe(0);
  expect(loadEnv({ ...open, PERSONAL_ACCOUNTS: "250" }).PERSONAL_ACCOUNTS).toBe(250);
  expect(loadEnv({ ...open, PERSONAL_ACCOUNTS: "" }).PERSONAL_ACCOUNTS).toBeUndefined();
  // As with an invitation: only with real accounts, and never in the database that is there anyway.
  expect(() => loadEnv({ WORKOS_SIGN_UP: "open" })).toThrow("WORKOS_SIGN_UP");
  expect(() => loadEnv({ ...open, DATABASE_PATH: " " })).toThrow("DATABASE_PATH");
  for (const wrong of ["-1", "1.5", "10001", "many"]) {
    expect(() => loadEnv({ ...open, PERSONAL_ACCOUNTS: wrong }), wrong).toThrow(
      "Invalid environment variables: PERSONAL_ACCOUNTS",
    );
  }
  for (const wrong of ["OPEN", "true", "2"]) {
    expect(() => loadEnv({ ...open, WORKOS_SIGN_UP: wrong }), wrong).toThrow("WORKOS_SIGN_UP");
  }
});
