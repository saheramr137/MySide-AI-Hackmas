import type { ViewSpec } from "@myside/contracts";
import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

test.use({ hasModel: true });

const cards: ViewSpec = {
  schemaVersion: 1,
  source: "tasks",
  layout: "cards",
  fields: ["priority"],
};
const prefer = (layout: "table" | "cards", alsoChangeView = false) => ({
  whose: "this_person",
  preference: { key: "layout", layout },
  scope: "this_workspace",
  when: null,
  alsoChangeView,
});

const ask = async (page: Page, request: string) => {
  await page.getByRole("textbox").fill(request);
  await page.keyboard.press("Enter");
};
const log = (page: Page) => page.getByRole("log");
const remembered = (page: Page) => page.getByRole("list", { name: "What MySide remembers" });

test("a preference is confirmed, shown in settings, private, and can be forgotten", async ({
  page,
  providers,
  browser,
  baseURL,
}) => {
  await page.goto("/tasks");
  await expect(page.getByText("No AI model here")).toHaveCount(0);
  providers.will("remember_preference", prefer("cards"));
  await ask(page, "I always prefer cards");
  const card = log(page).getByRole("group", { name: "Remember this from now on?" });
  await expect(card).toContainText("Prefer cards");
  await expect(card).toContainText("In Tasks");
  await expect(page.getByRole("group", { name: "Proposed view" })).toHaveCount(0);
  await card.getByRole("button", { name: "Remember" }).click();
  await expect(card.getByText(/^Remembered\./)).toBeVisible();

  await page.goto("/settings");
  await expect(remembered(page)).toContainText("Prefer cards");
  const operatorContext = await browser.newContext({ baseURL });
  await signIn(operatorContext, "baker");
  const operator = await operatorContext.newPage();
  await operator.goto("/settings");
  await expect(operator.getByText(/^Nothing yet\./)).toBeVisible();
  await operatorContext.close();

  await page.getByRole("button", { name: "Forget: Prefer cards" }).click();
  await expect(page.getByText(/^Nothing yet\./)).toBeVisible();
  await expect(page.locator("#remembered")).toBeFocused();
  await page.reload();
  await expect(page.getByText(/^Nothing yet\./)).toBeVisible();
});

test("a view and a memory are decided separately, and Not now saves nothing", async ({
  page,
  providers,
}) => {
  await page.goto("/tasks");
  providers.will("remember_preference", prefer("cards", true));
  providers.will("propose_view", { view: cards, asked: ["layout"] });
  await ask(page, "From now on use cards, and change this one too");
  const card = log(page).getByRole("group", { name: "Remember this from now on?" });
  await card.getByRole("button", { name: "Not now" }).click();
  await expect(card.getByText("Nothing was saved.")).toBeVisible();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await expect(page.getByText(/^Current view: cards/)).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByText(/^Nothing yet\./)).toBeVisible();
});

test("a view for now leaves the saved one behind it", async ({ page, providers }) => {
  await page.goto("/tasks");
  providers.will("propose_view", { view: cards, asked: ["layout"] });
  await ask(page, "Show cards");
  await page.getByRole("button", { name: "Keep this view" }).click();
  await expect(page.getByText(/^Current view: cards/)).toBeVisible();

  // With a view in use, the model gives only what changes, and the words that ask for it.
  providers.will("propose_view", {
    changes: { layout: { to: "table", words: "A table" } },
    temporary: true,
  });
  await ask(page, "A table, just this time");
  await page.getByRole("button", { name: "Use for now" }).click();
  await expect(page.getByRole("table", { name: "Tasks" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Only for now")).toBeVisible();
  await page.getByRole("button", { name: "Back to my view" }).click();
  await expect(page.getByText(/^Current view: cards/)).toBeVisible();
  await expect(page.getByText("Only for now")).toHaveCount(0);
});

test("a typed answer continues the question", async ({ page, providers }) => {
  await page.goto("/orders");
  providers.will("ask_question", { question: "How many units fit in one batch?", choices: [] });
  await ask(page, "Arrange my batches");
  await expect(log(page)).toContainText("How many units fit in one batch?");
  providers.will("propose_view", {
    view: {
      ...{ schemaVersion: 1, source: "batches", layout: "cards", fields: ["contents", "due"] },
      ...{ capacity: 6, visibility: { rule: "all" } },
    },
    asked: [],
  });
  await ask(page, "6");
  await page.getByRole("button", { name: "Keep this view" }).click();
  await expect(page.getByRole("list", { name: "Batches" }).getByRole("heading")).toHaveCount(3);
  // The model was given the whole conversation, and no customer's name.
  expect(providers.requests.at(-1)).toContain("Arrange my batches");
  expect(providers.requests.join()).not.toMatch(/Sarah|John/);
});

test("an outage is not answered with something else, and the request can be repeated", async ({
  page,
  providers,
}) => {
  await page.goto("/tasks");
  // Not one of the set phrases, which are answered without the model: see without-model.spec.ts.
  await ask(page, "Lay my jobs out as cards");
  await expect(log(page)).toContainText("The AI is unavailable right now");
  await expect(page.getByRole("group", { name: "Proposed view" })).toHaveCount(0);
  providers.will("propose_view", { view: cards, asked: ["layout"] });
  await log(page).getByRole("button", { name: "Ask the AI again" }).click();
  await expect(page.getByRole("group", { name: "Proposed view" })).toBeVisible();
});

test.describe("when today's requests are used up", () => {
  test.use({ dailyLimit: "1" });

  test("it says so, keeps the request, and everything else goes on", async ({
    page,
    providers,
  }) => {
    await page.goto("/tasks");
    providers.will("propose_view", { view: cards, asked: ["layout"] });
    await ask(page, "Show cards");
    await page.getByRole("button", { name: "Keep this view" }).click();
    await expect(page.getByText(/^Current view: cards/)).toBeVisible();

    await ask(page, "Show a table");
    await expect(log(page).getByText(/as many requests as it can for today/)).toBeVisible();
    await expect(log(page)).toContainText("Show a table");
    expect(providers.requests).toHaveLength(1);
    await page.reload();
    await expect(page.getByText(/^Current view: cards/)).toBeVisible();
  });
});

test.describe("in Arabic on a phone", () => {
  test.use({ locale: "ar-EG", viewport: { width: 320, height: 640 } });

  test("memory fits, reads from right to left, and is decided there", async ({
    page,
    providers,
  }) => {
    await page.goto("/tasks");
    await page.getByRole("button", { name: "غيّر طريقة العرض" }).click();
    providers.will("remember_preference", prefer("cards"));
    await ask(page, "دايمًا اعرض المهام بطاقات");
    const card = page.getByRole("group", { name: /من الآن فصاعدًا/ });
    await card.getByRole("button", { name: "تذكّر" }).click();
    await expect(card.getByText(/^تم التذكّر/)).toBeVisible();
    // What was decided is still decided after the sheet was closed.
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await page.getByRole("button", { name: "غيّر طريقة العرض" }).click();
    await expect(card.getByText(/^تم التذكّر/)).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/settings");
    await expect(page.getByRole("button", { name: /^نسيان/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
