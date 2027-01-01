import type { MeResponse, MemoryCopyResponse } from "@myside/contracts";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, test, vi } from "vitest";
import { MemoryPage } from "@/app/memory-page";
import { SearchProvider } from "@/app/search";
import { SessionProvider } from "@/features/session/session";
import { I18nProvider } from "@/i18n/i18n";
import { createQueryClient } from "@/lib/queries";

/* The switch for the search by meaning on "What I remember". The data is made up here. */

const me: MeResponse = {
  user: { id: "u1", name: "Noura" },
  role: "personal",
  permissions: ["datasets.import"],
};

/** Opens the page as the server would answer it, and says what has been sent. */
function open(status: MemoryCopyResponse) {
  const sent: unknown[] = [];
  const json = (code: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status: code,
      headers: { "content-type": "application/json" },
    });
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    if (path === "/api/focus") return Promise.resolve(json(200, { items: [] }));
    if (path !== "/api/memory/copy")
      return Promise.resolve(json(404, { error: { code: "NOT_FOUND", message: "Not found" } }));
    if (typeof init?.body === "string") {
      sent.push(JSON.parse(init.body));
      return Promise.resolve(json(200, { ...status, isAllowed: !status.isAllowed }));
    }
    return Promise.resolve(json(200, status));
  });
  const router = createMemoryRouter([{ path: "*", element: <MemoryPage /> }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <I18nProvider>
        <SessionProvider me={me}>
          <SearchProvider>
            <RouterProvider router={router} />
          </SearchProvider>
        </SessionProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return sent;
}

test("somebody with only their own data can allow the search by meaning, and nobody is asked for it", async () => {
  const sent = open({ isOffered: true, isAllowed: false, removing: 0 });
  const allow = await screen.findByRole<HTMLInputElement>("switch", {
    name: "Find my situations by their meaning",
  });
  // Off until they turn it on, and it says what leaves this place.
  expect(allow.checked).toBe(false);
  screen.getByText(/Your name, your records, your figures and your questions stay here/);
  expect(sent).toEqual([]);
  fireEvent.click(allow);
  await waitFor(() => expect(allow.checked).toBe(true));
  expect(sent).toEqual([{ isAllowed: true }]);
});

test("where there is no such service, nothing is said about it", async () => {
  open({ isOffered: false, isAllowed: false, removing: 0 });
  await screen.findByText("Nothing yet.");
  expect(screen.queryByRole("switch")).toBeNull();
});
