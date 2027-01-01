import type { Page } from "@playwright/test";
import { expect, test } from "./app";

test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

const batches = (page: Page) => page.getByRole("list", { name: "Batches" }).getByRole("heading");
const orders = (page: Page) => page.getByRole("table", { name: "Orders" }).getByRole("rowheader");

test("a risky request shows what it hides, and the safer version hides nothing", async ({
  page,
}) => {
  await page.goto("/orders");
  const before: unknown = await (await page.request.get("/api/orders")).json();

  await page.getByRole("textbox").fill("only show full batches.");
  await page.keyboard.press("Enter");

  const stage = (name: RegExp) => page.getByRole("radio", { name });
  await expect(stage(/^As you asked/)).toBeChecked();
  await expect(batches(page)).toHaveText(["Batch 1", "Batch 2", "Units for John"]);
  const hidden = page.getByRole("listitem").filter({ hasText: "Units for John" });
  await expect(hidden).toContainText("Hidden by this view");
  await expect(hidden).toContainText("5:00 PM");
  await expect(stage(/^As you asked.*12 of 14 visible — 2 hidden/)).toBeVisible();
  await expect(page.getByText("This view can't be kept.")).toBeVisible();

  // An unsafe view is never offered for approval; the way forward is the tested alternative.
  await expect(page.getByRole("button", { name: /^Keep/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Show the safer version" }).click();
  await expect(stage(/^Safer version.*14 of 14 visible/)).toBeChecked();
  await expect(batches(page)).toHaveText(["Batch 1", "Batch 2", "Batch 3"]);
  await expect(page.getByRole("button", { name: "Keep this view" })).toBeVisible();

  // The view in use stays one step away, for comparison.
  await stage(/^Your view now/).check();
  await expect(orders(page)).toHaveText(["Sarah", "John"]);

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(orders(page)).toHaveText(["Sarah", "John"]);
  expect(await (await page.request.get("/api/orders")).json()).toEqual(before);
});

test("on a phone, the way to the safer version is shown in full", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/orders");
  await page.getByRole("button", { name: "Change how this looks" }).click();
  await page.getByRole("button", { name: "Only show full batches" }).click();
  const safer = page.getByRole("button", { name: "Show the safer version" });
  await expect(safer).toBeVisible();
  expect(await safer.evaluate((button) => button.scrollWidth - button.clientWidth)).toBe(0);
});

for (const locale of ["en-US", "ar-EG"]) {
  test.describe(`on a small phone, ${locale}`, () => {
    test.use({ locale, viewport: { width: 320, height: 640 } });

    test("a preview begins below the title of the page, and not under it", async ({ page }) => {
      await page.goto("/orders");
      await page.getByRole("button").last().click();
      await page.getByRole("textbox").fill("only show full batches");
      await page.keyboard.press("Enter");
      const preview = page
        .getByRole("group")
        .filter({ has: page.getByRole("radio") })
        .first();
      await expect(preview).toBeFocused();
      // What was asked for is the first line of it. Whoever touches it touches these words, and nothing that lies above them.
      const words = preview.getByText("only show full batches");
      await expect
        .poll(() =>
          words.evaluate((line) => {
            const { left, top, width, height } = line.getBoundingClientRect();
            return line.contains(document.elementFromPoint(left + width / 2, top + height / 2));
          }),
        )
        .toBe(true);
    });
  });
}

test("the safer version can be kept, and the original restored", async ({ page }) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "Only show full batches" }).click();
  await page.getByRole("radio", { name: /^Safer version/ }).check();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await expect(page.getByRole("group", { name: "Proposed view" })).toHaveCount(0);
  await expect(batches(page)).toHaveCount(3);

  await page.getByRole("button", { name: "Restore original view" }).click();
  await expect(orders(page)).toHaveText(["Sarah", "John"]);
});

test("the agent asks when a request is unclear, and one press answers it", async ({ page }) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "Help me focus" }).click();
  await expect(page.getByText("What would help most right now?")).toBeVisible();
  await page.getByRole("button", { name: "Show the biggest orders first, as cards" }).click();
  const cards = page.getByRole("list", { name: "Orders" }).getByRole("heading");
  await expect(cards).toHaveText(["John", "Sarah"]);
});

test("without a speech service nobody records in vain, and typing still works", async ({
  page,
}) => {
  await page.goto("/orders");
  await expect(page.getByText("No AI model here")).toBeVisible();
  await page.getByRole("button", { name: "Speak" }).click();
  await expect(page.getByText("Voice requests aren't connected on this server")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await page.getByRole("textbox").fill("Something else");
  await page.keyboard.press("Enter");
  await expect(page.getByText("MySide can't show that yet")).toBeVisible();
});

test.describe("with a speech service", () => {
  test.use({ hasSpeech: true });

  test("a real recording becomes text that is checked before it is sent", async ({
    page,
    providers,
  }) => {
    providers.speech.transcript = "only show full batches";
    await page.goto("/orders");
    await page.getByRole("button", { name: "Speak" }).click();
    await expect(page.getByRole("timer")).toHaveText("0:01");
    await expect(page.getByRole("button", { name: "Done" })).toBeFocused();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("textbox")).toHaveValue("only show full batches");
    await expect(page.getByRole("textbox")).toBeFocused();
    expect(providers.speech.recordings[0]?.length).toBeGreaterThan(500);
    await expect(page.getByRole("group", { name: "Proposed view" })).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("group", { name: "Proposed view" })).toBeVisible();
  });
});
