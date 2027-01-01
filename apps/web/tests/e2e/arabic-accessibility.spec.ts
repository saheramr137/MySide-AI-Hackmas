import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

const expectAccessible = async (page: Page, state: string) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`);
  expect(summary, state).toEqual([]);
};

test("switching to Arabic mirrors the page, formats values, and survives a reload", async ({
  page,
}) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "العربية" }).click();
  await page.reload();

  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page).toHaveTitle("الطلبات | MySide AI");
  const table = page.getByRole("table", { name: "الطلبات" });
  await expect(table.getByRole("cell").first()).toContainText("٤:٥٥ م");
  await expect(table.getByText("٠ من ١٠")).toBeVisible();

  // The agent panel sits at the inline end: right in English, left in Arabic.
  const panel = await page.getByRole("complementary").boundingBox();
  expect(panel?.x).toBe(0);

  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeVisible();
});

test.describe("a phone with an Arabic browser", () => {
  test.use({ locale: "ar-EG", viewport: { width: 320, height: 640 } });

  test("starts in Arabic, completes the preview flow, and never scrolls sideways", async ({
    page,
  }) => {
    await page.goto("/tasks");
    await page.getByRole("button", { name: "غيّر طريقة العرض" }).click();
    await page.getByRole("button", { name: "اعرض مهامي كبطاقات، العاجلة أولًا" }).click();
    await expect(page.getByRole("status")).toHaveText("معاينة: بطاقات، العاجلة أولًا.");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await page.getByRole("button", { name: "إلغاء" }).click();
    await expect(page.getByRole("table", { name: "المهام" })).toBeVisible();
  });
});

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["en-US", "dark"],
  ["ar-EG", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    // Reduced motion so that nothing is measured halfway through a transition.
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("has no detectable accessibility problems", async ({ page }) => {
      await page.goto("/orders");
      await expect(page.getByRole("table")).toBeVisible();
      await expectAccessible(page, "table");

      // The first example is the one with a risk and a safer alternative.
      await page.getByRole("complementary").getByRole("listitem").first().click();
      await expect(page.getByRole("main").getByRole("group").first()).toBeFocused();
      await expectAccessible(page, "preview");

      await page.getByRole("group").getByRole("button").first().click();
      await expect(page.getByRole("radio").last()).toBeChecked();
      await expectAccessible(page, "safer version");

      await page.getByRole("group").getByRole("button").last().click();
      await page.setViewportSize({ width: 360, height: 680 });
      await page.getByRole("button").last().click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      await expectAccessible(page, "sheet");
    });

    test.describe("sign-in and batches", () => {
      test.use({ as: null });

      test("have no detectable accessibility problems", async ({ page, context }) => {
        await page.goto("/orders");
        await expect(page.getByRole("listitem")).toHaveCount(2);
        await expectAccessible(page, "sign-in");

        await signIn(context, "baker");
        await page.reload();
        await page.getByRole("complementary").getByRole("listitem").first().click();
        await page.getByRole("radio").last().check();
        await page.getByRole("group").getByRole("button").first().click();
        const trayButton = page.getByRole("listitem").getByRole("button").first();
        await trayButton.click();
        await expect(page.getByRole("main").getByRole("group")).toBeVisible();
        await expectAccessible(page, "recording a batch");

        await page.goto("/settings");
        await expect(page.getByRole("radio")).toHaveCount(4);
        await expect(page.getByRole("status")).toHaveCount(0);
        await expectAccessible(page, "settings");
      });
    });
  });
}
