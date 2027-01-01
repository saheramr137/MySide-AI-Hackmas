import { PreferencesResponseSchema } from "@myside/contracts";
import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

const capacity = (page: Page) =>
  page.getByRole("spinbutton", { name: "How many units fit in one batch?" });

const saveCapacity = async (page: Page, value: string) => {
  await capacity(page).fill(value);
  await page.getByRole("button", { name: "Save", exact: true }).click();
};

const stored = async (page: Page) =>
  PreferencesResponseSchema.parse(await (await page.request.get("/api/preferences")).json());

test("a saved capacity survives a reload, belongs to one person, and limits their views", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/settings");
  await expect(capacity(page)).toHaveValue("");
  await saveCapacity(page, "5");
  await expect(page.getByText("Saved. A batch fits 5.")).toBeVisible();
  await page.reload();
  await expect(capacity(page)).toHaveValue("5");
  await saveCapacity(page, "4");
  await expect(page.getByText("Saved. A batch fits 4.")).toBeVisible();

  const operatorContext = await browser.newContext({ baseURL });
  await signIn(operatorContext, "baker");
  const operator = await operatorContext.newPage();
  await operator.goto("/settings");
  await expect(capacity(operator)).toHaveValue("");
  await saveCapacity(operator, "8");
  await expect(operator.getByText("Saved. A batch fits 8.")).toBeVisible();

  await page.reload();
  await expect(capacity(page)).toHaveValue("4");
  expect(await stored(page)).toMatchObject({ preferences: { ovenCapacity: 4 } });
  expect(await stored(operator)).toMatchObject({ preferences: { ovenCapacity: 8 } });

  // The same request is too large for one of them and fits the other.
  for (const [person, fits] of [
    [page, false],
    [operator, true],
  ] as const) {
    await person.goto("/orders");
    await person.getByRole("textbox").fill("batches of 6");
    await person.keyboard.press("Enter");
    await expect(person.getByRole("group", { name: "Proposed view" })).toBeVisible();
    await expect(person.getByRole("button", { name: "Keep this view" })).toHaveCount(fits ? 1 : 0);
  }
  await operatorContext.close();
});

test("a save that fails keeps what was typed, stores nothing, and can be repeated", async ({
  page,
}) => {
  await page.goto("/settings");
  await saveCapacity(page, "6");
  await expect(page.getByText("Saved. A batch fits 6.")).toBeVisible();

  await page.route("**/api/preferences", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.continue(),
  );
  await saveCapacity(page, "9");
  await expect(page.getByText("That couldn't be saved. Try again.")).toBeVisible();
  await expect(page.getByText(/^Saved/)).toHaveCount(0);
  await expect(capacity(page)).toHaveValue("9");
  expect(await stored(page)).toMatchObject({ preferences: { ovenCapacity: 6 } });

  await page.unroute("**/api/preferences");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. A batch fits 9.")).toBeVisible();
  await page.reload();
  await expect(capacity(page)).toHaveValue("9");
});

test("a size saved on another device is not overwritten without a second look", async ({
  page,
}) => {
  await page.goto("/settings");
  await saveCapacity(page, "6");
  await expect(page.getByText("Saved. A batch fits 6.")).toBeVisible();
  const elsewhere = await page.request.patch("/api/preferences", {
    data: { expectedVersion: 1, changes: { ovenCapacity: 7 } },
  });
  expect(elsewhere.ok()).toBe(true);

  await saveCapacity(page, "9");
  await expect(page.getByText(/^Your settings changed somewhere else/)).toBeVisible();
  await expect(capacity(page)).toHaveValue("9");
  expect(await stored(page)).toMatchObject({ preferences: { ovenCapacity: 7 } });

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. A batch fits 9.")).toBeVisible();
});
