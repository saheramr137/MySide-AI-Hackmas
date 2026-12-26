import { expect, test } from "vitest";
import { loadEnv } from "../src/config/env.js";

test("applies defaults when variables are missing or empty", () => {
  expect(loadEnv({})).toEqual({ HOST: "127.0.0.1", PORT: 3000 });
  expect(loadEnv({ HOST: "", PORT: "" })).toEqual({ HOST: "127.0.0.1", PORT: 3000 });
});

test("rejects an invalid port by name without echoing its value", () => {
  expect(() => loadEnv({ PORT: "not-a-port" })).toThrow(/^Invalid environment variables: PORT$/);
});
