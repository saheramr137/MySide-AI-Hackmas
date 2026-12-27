import { expect, test } from "vitest";
import { allowsDemoSignIn, isLoopback, loadEnv } from "../src/config/env.js";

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
