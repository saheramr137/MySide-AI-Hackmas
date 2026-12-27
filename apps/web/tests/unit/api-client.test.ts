import { HealthResponseSchema } from "@myside/contracts";
import { expect, test, vi } from "vitest";
import { apiRequest } from "@/lib/api-client";

const respondWith = (body: string, status = 200) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status })));

const request = () => apiRequest("/api/health", HealthResponseSchema);

test("returns data that matches the contract", async () => {
  respondWith('{"status":"ok"}');
  await expect(request()).resolves.toEqual({ status: "ok" });
});

test("rejects a successful response that breaks the contract", async () => {
  respondWith('{"status":"great"}');
  await expect(request()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

test("surfaces the API's structured error", async () => {
  respondWith('{"error":{"code":"NOT_FOUND","message":"Not found"}}', 404);
  await expect(request()).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
});

test("says how long to wait after too many requests", async () => {
  const body = '{"error":{"code":"RATE_LIMITED","message":"Later"}}';
  const response = new Response(body, { status: 429, headers: { "Retry-After": "40" } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  await expect(request()).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfter: 40 });
});

test("handles a non-JSON failure such as a proxy error", async () => {
  respondWith("Bad gateway", 502);
  await expect(request()).rejects.toMatchObject({ status: 502, code: "UNKNOWN" });
});
