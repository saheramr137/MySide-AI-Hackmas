import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the page explains the risk with counts, and leads to the workspace", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Same data.Different worlds.");

  const steps = page.getByRole("group", { name: "Steps of the example" });
  await expect(page.getByText("12 of 14 visible — 2 hidden")).toBeVisible();
  await steps.getByRole("radio", { name: /safer rule/ }).check();
  await expect(page.getByText("14 of 14 visible")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tray 3" })).toBeVisible();
  await steps.getByRole("radio", { name: /^Today/ }).check();
  await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();

  await page.getByRole("link", { name: "Open the workspace" }).first().click();
  await expect(page).toHaveURL(/\/orders$/);
});

test("the views take turns until a person chooses one, and motion can be paused", async ({
  page,
}) => {
  await page.goto("/");
  const view = (name: RegExp) => page.getByRole("button", { name });
  await expect(view(/^Packed into trays/)).toHaveAttribute("aria-pressed", "true");
  await expect(view(/^Largest order/)).toHaveAttribute("aria-pressed", "true", { timeout: 8000 });

  await view(/^By pickup time/).click();
  await page.waitForTimeout(5000);
  await expect(view(/^By pickup time/)).toHaveAttribute("aria-pressed", "true");

  await view(/^Pause the motion/).click();
  await expect(view(/^Play the motion/)).toBeVisible();
});

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["en-US", "dark"],
  ["ar-EG", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("the landing page is still, accessible, and fits a 320 px phone", async ({ page }) => {
      await page.goto("/");
      // The example loads after the first screen.
      await expect(page.getByRole("radio")).toHaveCount(3);
      const moving = await page.evaluate(() => document.getAnimations().length);
      expect(moving).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);

      await page.setViewportSize({ width: 320, height: 640 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });
  });
}
