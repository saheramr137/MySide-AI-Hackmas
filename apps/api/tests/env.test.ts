import { expect, test } from "vitest";
import { loadEnv } from "../src/config/env.js";

test("reads the Gemini settings, and treats empty ones as unset", () => {
  const { GEMINI_API_KEY, GEMINI_MODEL } = loadEnv({ GEMINI_API_KEY: " key ", GEMINI_MODEL: "m" });
  expect([GEMINI_API_KEY, GEMINI_MODEL]).toEqual(["key", "m"]);
  expect(loadEnv({ GEMINI_API_KEY: "", GEMINI_MODEL: "" }).GEMINI_API_KEY).toBeUndefined();
});

test("applies defaults when variables are missing or empty", () => {
  expect(loadEnv({})).toEqual({ HOST: "127.0.0.1", PORT: 3000 });
  expect(loadEnv({ HOST: "", PORT: "" })).toEqual({ HOST: "127.0.0.1", PORT: 3000 });
});

test("rejects an invalid port by name without echoing its value", () => {
  expect(() => loadEnv({ PORT: "not-a-port" })).toThrow(/^Invalid environment variables: PORT$/);
});
