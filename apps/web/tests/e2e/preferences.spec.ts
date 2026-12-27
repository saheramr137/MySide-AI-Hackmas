import { PreferencesResponseSchema } from "@myside/contracts";
import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

const oven = (page: Page) =>
  page.getByRole("spinbutton", { name: "How many cookies fit in your oven at once?" });

const saveOven = async (page: Page, capacity: string) => {
  await oven(page).fill(capacity);
  await page.getByRole("button", { name: "Save", exact: true }).click();
};

const stored = async (page: Page) =>
  PreferencesResponseSchema.parse(await (await page.request.get("/api/preferences")).json());

test("a saved oven size survives a reload, belongs to one person, and limits their views", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/settings");
  await expect(oven(page)).toHaveValue("");
  await saveOven(page, "5");
  await expect(page.getByText("Saved. Your oven fits 5.")).toBeVisible();
  await page.reload();
  await expect(oven(page)).toHaveValue("5");
  await saveOven(page, "4");
  await expect(page.getByText("Saved. Your oven fits 4.")).toBeVisible();

  const bakerContext = await browser.newContext({ baseURL });
  await signIn(bakerContext, "baker");
  const baker = await bakerContext.newPage();
  await baker.goto("/settings");
  await expect(oven(baker)).toHaveValue("");
  await saveOven(baker, "8");
  await expect(baker.getByText("Saved. Your oven fits 8.")).toBeVisible();

  await page.reload();
  await expect(oven(page)).toHaveValue("4");
  expect(await stored(page)).toMatchObject({ preferences: { ovenCapacity: 4 } });
  expect(await stored(baker)).toMatchObject({ preferences: { ovenCapacity: 8 } });

  // The same request is too large for one oven and fits the other.
  for (const [person, fits] of [
    [page, false],
    [baker, true],
  ] as const) {
    await person.goto("/orders");
    await person.getByRole("textbox").fill("trays of 6");
    await person.keyboard.press("Enter");
    await expect(person.getByRole("group", { name: "Proposed view" })).toBeVisible();
    await expect(person.getByRole("button", { name: "Keep this view" })).toHaveCount(fits ? 1 : 0);
  }
  await bakerContext.close();
});

test("a save that fails keeps what was typed, stores nothing, and can be repeated", async ({
  page,
}) => {
  await page.goto("/settings");
  await saveOven(page, "6");
  await expect(page.getByText("Saved. Your oven fits 6.")).toBeVisible();

  await page.route("**/api/preferences", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.continue(),
  );
  await saveOven(page, "9");
  await expect(page.getByText("That couldn't be saved. Try again.")).toBeVisible();
  await expect(page.getByText(/^Saved/)).toHaveCount(0);
  await expect(oven(page)).toHaveValue("9");
  expect(await stored(page)).toMatchObject({ preferences: { ovenCapacity: 6 } });

  await page.unroute("**/api/preferences");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. Your oven fits 9.")).toBeVisible();
  await page.reload();
  await expect(oven(page)).toHaveValue("9");
});

test("a size saved on another device is not overwritten without a second look", async ({
  page,
}) => {
  await page.goto("/settings");
  await saveOven(page, "6");
  await expect(page.getByText("Saved. Your oven fits 6.")).toBeVisible();
  const elsewhere = await page.request.patch("/api/preferences", {
    data: { expectedVersion: 1, changes: { ovenCapacity: 7 } },
  });
  expect(elsewhere.ok()).toBe(true);

  await saveOven(page, "9");
  await expect(page.getByText(/^Your settings changed somewhere else/)).toBeVisible();
  await expect(oven(page)).toHaveValue("9");
  expect(await stored(page)).toMatchObject({ preferences: { ovenCapacity: 7 } });

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. Your oven fits 9.")).toBeVisible();
});
