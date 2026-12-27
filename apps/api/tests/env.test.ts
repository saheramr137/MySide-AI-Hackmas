import { expect, test } from "vitest";
import { isLoopback, loadEnv } from "../src/config/env.js";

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
