import {
  DatasetQueryResponseSchema,
  DiscoveryResponseSchema,
  type DatasetDetail,
  type DiscoveryResponse,
  type MeResponse,
} from "@myside/contracts";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, expect, test, vi } from "vitest";
import { DataPage } from "@/app/data-page";
import { SearchProvider } from "@/app/search";
import { SessionProvider } from "@/features/session/session";
import { I18nProvider } from "@/i18n/i18n";
import { createQueryClient } from "@/lib/queries";

/* The page about one dataset, with what the server could answer. The data is made up here. */

const me: MeResponse = {
  user: { id: "u1", name: "Noura" },
  role: "personal",
  permissions: ["datasets.import"],
};
const summary = {
  ...{ id: "d1", title: "Lessons", source: "import" as const, mine: true, shared: false },
  // As many as the first question of a conversation has.
  version: 1,
};
const detail: DatasetDetail = {
  ...summary,
  recordCount: 6,
  fields: ["Subject", "Hours", "Day"].map((name) => ({
    ...{ name, type: null, unclear: null, totalsOnly: null, sharedWithAi: false },
  })),
};
const figures = (rows: [string | null, string][]) => ({
  kind: "answer" as const,
  operation: "breakdown" as const,
  groupedBy: rows[0]?.[0] === null ? [] : [{ field: "Subject", bucket: null }],
  periods: null,
  limitations: ["only_records_you_may_see" as const],
  result: {
    kind: "summary" as const,
    groups: rows.map(([by, value]) => ({
      by: by === null ? [] : [by],
      figures: { total_hours: { value, unit: null } },
    })),
    total: rows.length,
    evidence: {
      dataset: { id: "d1", version: 1 },
      filters: [],
      fields: [],
      calculations: [{ measure: "total_hours", method: "sum" as const, fields: ["Hours"] }],
      rows: {
        counts: "only_records_you_may_see" as const,
        ...{ considered: 6, used: 6, excluded: { byFilters: 0, outsidePeriods: 0 } },
      },
      warnings: [],
    },
  },
});
const both = (text: string) => ({ en: text, ar: text });
const discovery: DiscoveryResponse = DiscoveryResponseSchema.parse({
  dataset: summary,
  questions: [
    { id: "q1", text: both("Hours by Subject") },
    { id: "q2", text: both("What is the total Hours?") },
  ],
  overview: [
    {
      ...{ id: "o1", title: both("Hours by Subject"), question: both("Hours by Subject") },
      displays: ["bar", "table"],
      answer: figures([
        ["Physics", "3.75"],
        ["Music", "4.25"],
      ]),
    },
    {
      ...{ id: "o2", title: both("Total Hours"), question: both("What is the total Hours?") },
      displays: ["kpi"],
      answer: figures([[null, "8"]]),
    },
  ],
  // Something is still open, so that this question and the answer are on the page together.
  toConfirm: [
    { field: "Day", type: "date", open: [{ kind: "date_order", options: ["day", "month"] }] },
  ],
});

/** What the page has sent. */
const sent: unknown[] = [];
/** Answers as the server does, and keeps what it was asked. */
function serve(
  overrides: Record<string, () => Response> = {},
  followUps: { id: string; text: { en: string; ar: string } }[] = [],
) {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const asked: string[] = [];
  let answers = 0;
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    asked.push(path);
    if (typeof init?.body === "string") sent.push(JSON.parse(init.body));
    const answer = {
      "/api/datasets": () => json(200, { datasets: [summary], canImport: true, canAsk: true }),
      "/api/datasets/d1": () => json(200, detail),
      "/api/datasets/d1/discovery": () => json(200, discovery),
      "/api/saved-views": () => json(200, { views: [] }),
      "/api/agent/status": () => json(200, { model: true, speech: false }),
      "/api/datasets/query": () => {
        answers += 1;
        return json(
          200,
          DatasetQueryResponseSchema.parse({
            ...figures([
              ["Physics", "3.75"],
              ["Music", "4.25"],
            ]),
            conversationId: "c1",
            ...{ answerId: `a${String(answers)}`, displays: ["bar", "table"] },
            told: [
              { kind: "answer", text: both(`Music has the most hours (${String(answers)}).`) },
            ],
            followUps,
          }),
        );
      },
      ...overrides,
    }[path];
    return Promise.resolve(
      answer?.() ?? json(404, { error: { code: "NOT_FOUND", message: "Not found" } }),
    );
  });
  return asked;
}

function open(path = "/data/d1") {
  const router = createMemoryRouter(
    [
      { path: "/data/:datasetId", element: <DataPage /> },
      { path: "*", element: <p>Another page</p> },
    ],
    { initialEntries: [path] },
  );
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
  return router;
}
/** A window as wide as a desktop has it, or a phone. */
const setWidth = (px: number) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: px >= Number(/min-width: (\d+)rem/.exec(query)?.[1] ?? Infinity) * 16,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

beforeEach(() => {
  sent.length = 0;
  localStorage.clear();
  document.documentElement.lang = "en";
  setWidth(1440);
});

test("an answer and what is still open stand side by side, although version and question have the same number", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  serve();
  open();
  const look = await screen.findByRole("button", { name: /Look closer.*Hours by Subject/ });
  fireEvent.click(look);
  expect((await screen.findAllByRole("heading", { level: 2 }))[0]?.textContent).toBeTruthy();
  expect(await screen.findByRole("region", { name: "Hours by Subject" })).toBeTruthy();
  expect(screen.getByText("How should MySide read these columns?")).toBeTruthy();
  // React says so if two children of one parent have the same key.
  expect(errors.mock.calls.map(([message]) => String(message))).toEqual([]);
});

test("the next answer begins with its own display, not with the one chosen before", async () => {
  serve();
  open();
  const suggestions = within(
    (await screen.findAllByRole("list", { name: "Try asking" }))[0] ?? document.body,
  );
  fireEvent.click(suggestions.getByRole("button", { name: "Hours by Subject" }));
  const ways = async () => within(await screen.findByRole("group", { name: "Show as" }));
  fireEvent.click((await ways()).getByRole("button", { name: "Table" }));
  expect((await ways()).getByRole("button", { name: "Table", pressed: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "What is the total Hours?" }));
  await screen.findByRole("region", { name: "What is the total Hours?" });
  expect((await ways()).getByRole("button", { name: "Bars", pressed: true })).toBeTruthy();
});

test("the agent says the answer in words and offers how to go on, without a model", async () => {
  serve({}, [{ id: "f1", text: { en: "The same by Day", ar: "نفس الكلام حسب اليوم" } }]);
  open();
  fireEvent.click(await screen.findByRole("button", { name: /Look closer.*Hours by Subject/ }));
  const log = within(await screen.findByRole("log"));
  expect(await log.findByText("Music has the most hours (1).")).toBeTruthy();
  expect(log.queryByText(/in your workspace/)).toBeNull();
  // The first suggestions stay in reach below it.
  expect(screen.getByRole("list", { name: "Try asking" })).toBeTruthy();
  const next = within(log.getByRole("list", { name: "Go on from here" }));
  fireEvent.click(next.getByRole("button", { name: "The same by Day" }));
  expect(await log.findByText("Music has the most hours (2).")).toBeTruthy();
  expect(await screen.findByRole("region", { name: "The same by Day" })).toBeTruthy();
  expect(sent.at(-1)).toEqual({ conversationId: "c1", answerId: "a1", followUpId: "f1" });
  // The first answer keeps its words, and can be shown again.
  expect(log.getByText("Music has the most hours (1).")).toBeTruthy();
  fireEvent.click(log.getByRole("button", { name: "Show this answer" }));
  expect(await screen.findByRole("region", { name: "Hours by Subject" })).toBeTruthy();
});

test("the single figures of the overview stand before its charts", async () => {
  serve();
  open();
  const glance = await screen.findByRole("region", { name: "At a glance" });
  const titles = within(glance).getAllByRole("heading", { level: 3 });
  expect(titles.map((title) => title.textContent)).toEqual(["Total Hours", "Hours by Subject"]);
});

test("what does not exist is asked for once, and the person is told where to go on", async () => {
  const asked = serve();
  open("/data/nothing");
  expect(await screen.findByText("There is nothing here for you to open")).toBeTruthy();
  expect(asked.filter((path) => path === "/api/datasets/nothing")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
});

test("on a server that can't be reached, trying again brings the page", async () => {
  let isDown = true;
  const asked = serve({
    "/api/datasets/d1": () =>
      isDown
        ? new Response("", { status: 502 })
        : new Response(JSON.stringify(detail), {
            headers: { "content-type": "application/json" },
          }),
  });
  open();
  const again = await screen.findByRole("button", { name: /try again/i }, { timeout: 4000 });
  expect(asked.filter((path) => path === "/api/datasets/d1").length).toBeGreaterThan(1);
  isDown = false;
  fireEvent.click(again);
  expect(await screen.findByRole("heading", { level: 1, name: "Lessons" })).toBeTruthy();
});

test("the sidebar can be small, and stays so on this device", async () => {
  serve();
  open();
  await screen.findByRole("heading", { level: 1, name: "Lessons" });
  expect(screen.getByText("Search").className).not.toContain("sr-only");
  fireEvent.click(screen.getByRole("button", { name: "Make the sidebar small" }));
  expect(screen.getByText("Search").className).toContain("sr-only");
  expect(localStorage.getItem("myside-sidebar-small")).toBe("yes");
  fireEvent.click(screen.getByRole("button", { name: "Show names in the sidebar" }));
  expect(localStorage.getItem("myside-sidebar-small")).toBeNull();
});

test("the agent can be put away, and comes back when it is asked from elsewhere", async () => {
  serve({
    "/api/datasets/query": () => new Response("", { status: 502 }),
  });
  open();
  const agent = () => screen.queryByRole("complementary", { name: "MySide agent" });
  await waitFor(() => expect(agent()).not.toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Hide the agent" }));
  expect(agent()).toBeNull();
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  const search = await screen.findByRole("combobox", { name: "Search and commands" });
  fireEvent.change(search, { target: { value: "Which subject took longest" } });
  fireEvent.keyDown(search, { key: "Enter" });
  // The request could not be answered, and the agent says so.
  await waitFor(() => expect(agent()).not.toBeNull());
  expect(within(agent() ?? document.body).getByText("Which subject took longest")).toBeTruthy();
});

test("a place is found by typing, also with other letters for the same word", async () => {
  serve();
  const router = open();
  await screen.findByRole("heading", { level: 1, name: "Lessons" });
  fireEvent.keyDown(document, { key: "k", metaKey: true });
  const search = await screen.findByRole("combobox", { name: "Search and commands" });
  fireEvent.change(search, { target: { value: "sett" } });
  const found = screen.getAllByRole("option");
  expect(found[0]?.textContent).toBe("Settings");
  expect(found[0]?.getAttribute("aria-selected")).toBe("true");
  expect(search.getAttribute("aria-activedescendant")).toBe(found[0]?.id);
  fireEvent.keyDown(search, { key: "Enter" });
  await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
});
