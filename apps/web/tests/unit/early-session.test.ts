import { baker } from "@myside/contracts/fixtures";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { meQuery } from "@/lib/queries";

const answer = () => new Response(JSON.stringify(baker));
afterEach(() => (window.earlySession = undefined));

test("the session that the page asked for early is used once, and then asked for again", async () => {
  const fetchAgain = vi.fn(() => Promise.resolve(answer()));
  vi.stubGlobal("fetch", fetchAgain);
  window.earlySession = Promise.resolve(answer());
  const client = new QueryClient();
  await expect(client.fetchQuery({ ...meQuery, staleTime: 0 })).resolves.toEqual(baker);
  expect(fetchAgain).not.toHaveBeenCalled();
  await expect(client.fetchQuery({ ...meQuery, staleTime: 0 })).resolves.toEqual(baker);
  expect(fetchAgain).toHaveBeenCalledOnce();
});

test("an early request that failed is asked again", async () => {
  vi.stubGlobal("fetch", () => Promise.resolve(answer()));
  window.earlySession = Promise.reject(new TypeError("offline"));
  const client = new QueryClient();
  await expect(client.fetchQuery({ ...meQuery, retry: 1, retryDelay: 0 })).resolves.toEqual(baker);
});
