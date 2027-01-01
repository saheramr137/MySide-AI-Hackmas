import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * Somebody whom an organization let in to work with data of their own. A stand-in for WorkOS says that the role is "personal".
 * What the server refuses is in the API's tests. Here it is what the person is offered.
 */

const LESSONS = [
  "Lesson,Subject,Hours",
  "2026-10-05,Physics,1.5",
  "2026-10-12,Music,2",
  "2026-11-02,Physics,1",
  "2026-11-16,Music,0.75",
  "2026-12-07,Physics,1.25",
  "2026-12-14,Music,1.5",
].join("\n");

test.use({ as: null, hasBox: true, account: "personal" });

const open = async (page: Page, path = "/data") => {
  await page.goto("/api/session/sign-in");
  await page.goto(path);
};
const choose = (page: Page) =>
  page.locator('input[type="file"]').setInputFiles({
    ...{ name: "Lessons.csv", mimeType: "text/csv", buffer: Buffer.from(LESSONS) },
  });
const expectWellMade = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
  for (const width of [390, 320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${width}`).toBe(0);
  }
};

test("brings in a file, keeps a view of it, finds it again, and deletes everything", async ({
  page,
}) => {
  const refused: string[] = [];
  page.on("response", (response) => {
    if (response.status() === 403) refused.push(response.url());
  });
  await open(page);
  await page.getByRole("link", { name: "Import a CSV file" }).click();
  await choose(page);
  await expect(page.getByText(/^What you import is only for you\./)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Share/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lessons");
  await expect(page.getByText("Only you", { exact: true })).toBeVisible();

  const glance = page.getByRole("region", { name: "At a glance" });
  await glance
    .getByRole("button", { name: /Look closer.*Subject/ })
    .first()
    .click();
  await expect(page.getByRole("row", { name: /Physics/ })).toBeVisible();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await page.getByRole("textbox", { name: "Name of the view" }).fill("By subject");
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await expect(page.getByText("Kept in your workspace.")).toBeVisible();

  await page.goto("/data");
  await page.getByRole("link", { name: /By subject/ }).click();
  await expect(page.getByRole("row", { name: /Physics/ })).toBeVisible();
  await page.goto("/data");
  await page
    .getByRole("link", { name: /^Lessons/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Delete this data" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByText("Nothing of your own here yet.")).toBeVisible();
  await expect(page.getByText("By subject")).toHaveCount(0);
  // Nothing on the way asked for what this account may not have.
  expect(refused).toEqual([]);
});

test("comes in from the first page, signs in, and is in the workspace", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open workspace" }).first().click();
  await expect(page).toHaveURL(/\/data$/);
  await expect(
    page.getByRole("complementary", { name: "Same data. Different worlds." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Continue to sign in" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your workspace");
  await expect(page).toHaveURL(/\/data$/);
});

test("is not offered what a team shares, and an address leads to one's own data", async ({
  page,
}) => {
  await open(page);
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link")).toHaveText(["Data", "What I remember"]);
  await expect(page.getByRole("heading", { name: "Team workspace" })).toHaveCount(0);
  await expect(page.getByText("Team workspace")).toHaveCount(0);
  for (const path of ["/orders", "/orders/import", "/orders/report", "/tasks"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your workspace");
    await expect(page).toHaveURL(/\/data$/);
  }
  await page.goto("/settings");
  await expect(page.getByRole("main").getByText("Personal account", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What MySide remembers" })).toBeVisible();
  await expect(page.getByRole("spinbutton")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Reset/ })).toHaveCount(0);
});

test.describe("an owner in the same app", () => {
  test.use({ account: "owner" });

  test("still has the shared records, and may share", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("navigation").getByRole("link")).toHaveText([
      ...["Data", "What I remember", "Orders", "Tasks"],
    ]);
    await page.getByRole("navigation").getByRole("link", { name: "Orders" }).click();
    await expect(page).toHaveURL(/\/orders$/);
    await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();
    await page.goto("/data/import");
    await choose(page);
    await expect(page.getByRole("checkbox", { name: /Share this data/ })).toBeVisible();
  });
});

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });
    const isArabic = locale === "ar-EG";

    test("is accessible and fits every screen", async ({ page }) => {
      await open(page);
      await expect(page.locator("html")).toHaveAttribute("dir", isArabic ? "rtl" : "ltr");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        isArabic ? "مساحة عملك" : "Your workspace",
      );
      await expectWellMade(page);
      await page.goto("/data/import");
      await choose(page);
      await expect(page.locator('button[type="submit"]')).toBeVisible();
      await expect(
        page.getByText(isArabic ? /^ما تستورده لك وحدك\./ : /^What you import is only for you\./),
      ).toBeVisible();
      await expectWellMade(page);
      await page.goto("/settings");
      await expect(
        page
          .getByRole("main")
          .getByText(isArabic ? "حساب شخصي" : "Personal account", { exact: true }),
      ).toBeVisible();
      await expectWellMade(page);
    });
  });
}
