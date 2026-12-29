import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./app";

test("the first page is about one person's own data, and a team is a choice", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your data.Your answers.");
  await expect(page.locator("main")).not.toContainText(/bak(e|ing)|cookie|oven|tray/i);
  await expect(page.getByText("Example", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clients" }).click();
  await expect(page.getByText("Orion Labs")).toBeVisible();
  await page.getByRole("link", { name: "See how a bakery works like this" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Same data.Different worlds.");
  await page.getByRole("link", { name: "MySide home" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your data.Your answers.");
  await page.getByRole("link", { name: "Open the workspace" }).click();
  await expect(page).toHaveURL(/\/data$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your workspace");
});

test("the bakery story explains the risk with counts, and leads to the workspace", async ({
  page,
}) => {
  await page.goto("/bakery");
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
  await page.goto("/bakery");
  const view = (name: RegExp) => page.getByRole("button", { name });
  await expect(view(/^Packed into trays/)).toHaveAttribute("aria-pressed", "true");
  await expect(view(/^Largest order/)).toHaveAttribute("aria-pressed", "true", { timeout: 8000 });

  await view(/^By pickup time/).click();
  await page.waitForTimeout(5000);
  await expect(view(/^By pickup time/)).toHaveAttribute("aria-pressed", "true");

  await view(/^Pause the motion/).click();
  await expect(view(/^Play the motion/)).toBeVisible();
});

test("the picture follows the chapter being read, and always draws the same 14 records", async ({
  page,
}) => {
  await page.goto("/bakery");
  const drawing = page.locator("svg[data-showing]");
  const pieces = drawing.locator("g[transform]:has(> circle + text)");
  for (const chapter of ["source", "owner", "baker", "kept", "owner"]) {
    // As if a person scrolled until the words are where they read.
    await page.locator(`[data-chapter=${chapter}]`).evaluate((item) => {
      const { top, height } = item.getBoundingClientRect();
      window.scrollBy({ top: top + height / 2 - window.innerHeight * 0.55, behavior: "instant" });
    });
    await expect(drawing).toHaveAttribute("data-showing", chapter);
    await expect(pieces).toHaveCount(14);
  }
});

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["en-US", "dark"],
  ["ar-EG", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("the first page is accessible and fits every screen", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("figure")).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 800 });
        const overflow = () =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth;
        expect(await page.evaluate(overflow)).toBe(0);
      }
    });

    test("the bakery story is still, accessible, and fits a 320 px phone", async ({ page }) => {
      await page.goto("/bakery");
      // The example loads after the first screen.
      await expect(page.getByRole("radio")).toHaveCount(3);
      const moving = await page.evaluate(() => document.getAnimations().length);
      expect(moving).toBe(0);
      // The threads are drawn, but as a picture.
      const threads = page.locator("canvas").last();
      const picture = () => threads.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
      const first = await picture();
      expect(first.length).toBeGreaterThan(5000);
      await page.waitForTimeout(300);
      expect(await picture()).toBe(first);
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
