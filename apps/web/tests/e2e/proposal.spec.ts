import { expect, test, type Page } from "@playwright/test";

test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

const trays = (page: Page) => page.getByRole("list", { name: "Trays" }).getByRole("heading");
const orders = (page: Page) => page.getByRole("table", { name: "Orders" }).getByRole("rowheader");

test("a risky request shows what it hides, and the safer version hides nothing", async ({
  page,
}) => {
  await page.goto("/orders");
  const before: unknown = await (await page.request.get("/api/orders")).json();

  await page.getByRole("textbox").fill("only show full trays.");
  await page.keyboard.press("Enter");

  const requested = page.getByRole("radio", { name: /^Only full trays/ });
  await expect(requested).toBeChecked();
  await expect(trays(page)).toHaveText(["Tray 1", "Tray 2"]);
  await expect(page.getByText("Shows 12 of 14 cookies")).toBeVisible();
  await expect(page.getByText("Hides 2 cookies for John, pickup 5:00 PM")).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep with 2 hidden" })).toBeVisible();

  await requested.press("ArrowDown");
  await expect(trays(page)).toHaveText(["Tray 1", "Tray 2", "Tray 3"]);
  await expect(page.getByRole("button", { name: "Keep this view" })).toBeVisible();

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(orders(page)).toHaveText(["Sarah", "John"]);
  expect(await (await page.request.get("/api/orders")).json()).toEqual(before);
});

test("the safer version can be kept, and the original restored", async ({ page }) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "Only show full trays" }).click();
  await page.getByRole("radio", { name: /pickups within 30 minutes/ }).check();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await expect(page.getByRole("group", { name: "Proposed view" })).toHaveCount(0);
  await expect(trays(page)).toHaveCount(3);

  await page.getByRole("button", { name: "Restore original view" }).click();
  await expect(orders(page)).toHaveText(["Sarah", "John"]);
});

test("a kept view that hides records keeps saying so", async ({ page }) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "Only show full trays" }).click();
  await page.getByRole("button", { name: "Keep with 2 hidden" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Showing: Only full trays. Shows 12 of 14 cookies.",
  );
});

test("a real recording ends with a clear message, and typing still works", async ({ page }) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "Speak" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:01");
  await expect(page.getByRole("button", { name: "Done" })).toBeFocused();
  await page.getByRole("button", { name: "Done" }).click();

  await expect(page.getByText("Voice requests aren't connected yet")).toBeVisible();
  await expect(page.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("Something else");
  await page.keyboard.press("Enter");
  await expect(page.getByText("only knows the examples below")).toBeVisible();
});
