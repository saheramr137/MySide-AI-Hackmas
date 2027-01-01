import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./app";

/* The frame around every page: finding the way by keyboard, and arranging the screen. */

test("every place is one shortcut away, and the keyboard is enough", async ({ page }) => {
  await page.goto("/data");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your workspace");
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Search and commands" });
  await expect(search).toBeFocused();
  await search.fill("expenses");
  // The page comes first, and then the agent, which this page has as well.
  await expect(page.getByRole("option")).toHaveText([/Personal expenses/, /^expenses/]);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Personal expenses");
  await expect(search).toHaveCount(0);

  // It closes without doing anything, and the focus is where it was.
  const button = page.getByRole("button", { name: /^Search/ });
  await button.click();
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page).toHaveURL(/example-expenses$/);
});

test("a view can be asked for from the search, and it is a preview first", async ({ page }) => {
  await page.goto("/orders");
  await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search and commands" }).fill("batches of 6");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Proposed view" })).toBeFocused();
  await expect(page.getByText(/^Previewing:/)).toBeVisible();
  await expect(page.getByText("You kept a view")).toHaveCount(0);
});

test("what is typed while the page is still loading is not lost", async ({ page }) => {
  let answer = () => undefined as void;
  const isAsked = new Promise<void>((resolve) => {
    void page.route("**/api/datasets/example-campaigns", async (route) => {
      resolve();
      await new Promise<void>((go) => (answer = go));
      await route.continue();
    });
  });
  await page.goto("/data/example-campaigns");
  await isAsked;
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Search and commands" });
  await search.pressSequentially("inv");
  answer();
  await expect(page.locator("h1")).toHaveText("Marketing campaigns");
  await expect(search).toHaveValue("inv");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("h1")).toBeFocused();
});

test("the sidebar and the agent stay as the person left them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/orders");
  await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();
  const width = () =>
    page.locator("main").evaluate((main) => Math.round(main.getBoundingClientRect().width));
  const before = await width();
  await page.getByRole("button", { name: "Make the sidebar small" }).click();
  await page.getByRole("button", { name: "Hide the agent" }).click();
  await expect(page.getByRole("complementary", { name: "MySide agent" })).toHaveCount(0);
  await expect.poll(width).toBeGreaterThan(before + 400);

  await page.reload();
  await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show names in the sidebar" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "MySide agent" })).toHaveCount(0);
  // Its places still have names for everyone who cannot see the signs.
  await expect(page.getByRole("navigation").getByRole("link")).toHaveText([
    ...["Data", "What I remember", "Orders", "Tasks"],
  ]);
  await page.getByRole("button", { name: "Ask MySide" }).click();
  await expect(page.getByRole("complementary", { name: "MySide agent" })).toBeVisible();
});

for (const [locale, colorScheme] of [
  ["en-US", "dark"],
  ["ar-EG", "light"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("the search is accessible and fits every screen", async ({ page }) => {
      await page.goto("/data");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.keyboard.press("Control+k");
      await expect(page.getByRole("combobox")).toBeFocused();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual(
        [],
      );
      for (const width of [320, 390, 768, 1024]) {
        await page.setViewportSize({ width, height: 640 });
        const box = await page.getByRole("dialog").boundingBox();
        expect(box?.x, `${width}`).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0), `${width}`).toBeLessThanOrEqual(width);
        expect((box?.y ?? 0) + (box?.height ?? 0), `${width}`).toBeLessThanOrEqual(640);
      }
    });
  });
}
