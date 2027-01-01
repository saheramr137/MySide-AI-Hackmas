import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

/*
 * One person and a file of their own, through the real pages, routes, engine and database. There is no model on these servers, except
 * in the last group, whose replies are scripted.
 */

const FILE = [
  "Date,Category,Amount",
  "2026-10-01,Food,$120.50",
  "2026-10-15,Home,$900.25",
  "2026-11-02,Food,$80.25",
  "2026-11-20,Fun,$45.00",
  "2026-12-05,Home,$910.00",
  "2026-12-09,Food,",
].join("\n");

async function choose(page: Page, content = FILE, name = "My spending.csv") {
  await page.goto("/data/import");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(content) });
  await expect(page.getByRole("combobox", { name: /Read as|يُقرأ/ }).first()).toBeVisible();
}
async function bring(page: Page) {
  await choose(page);
  await page.getByRole("combobox", { name: "Currency" }).selectOption("USD");
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My spending");
}
const answer = (page: Page) => page.getByRole("region", { name: "Answer", exact: true });
const BY_CATEGORY = /What is the total .*Amount.* for each .*Category/;

const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
};
const expectFits = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

test("from a file to an overview, an answer, and a view that is there after a refresh", async ({
  page,
}) => {
  await page.goto("/data");
  await expect(page.getByText("Nothing of your own here yet.")).toBeVisible();
  await bring(page);
  await expect(page.getByText("Only you", { exact: true })).toBeVisible();

  // The first look needs no question and no model.
  const glance = page.getByRole("region", { name: "At a glance" });
  await expect(glance).toContainText("2,056 USD");
  await expect(glance).toContainText("1,810.25 USD");
  await page.getByRole("button", { name: BY_CATEGORY }).first().click();
  await expect(answer(page).getByRole("row", { name: /Home/ })).toContainText("1,810.25");
  await expect(answer(page).getByRole("row", { name: /Food/ })).toContainText("200.75");
  await expect(page.getByText(/6 of the 6 records/)).toBeVisible();
  await expect(page.getByText(/not counted as zero/)).toBeVisible();

  // Another look at the same answer.
  const displays = page.getByRole("group", { name: "Show as" });
  await expect(page.getByRole("img", { name: /Chart of/ })).toBeVisible();
  await displays.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("img", { name: /Chart of/ })).toHaveCount(0);
  await expect(answer(page).getByRole("row", { name: /Home/ })).toContainText("1,810.25");

  await page.getByRole("button", { name: "Keep this view" }).click();
  await page.getByRole("textbox", { name: "Name of the view" }).fill("Where it goes");
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await page.getByRole("link", { name: "Open it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where it goes");
  await page.reload();
  await expect(answer(page).getByRole("row", { name: /Home/ })).toContainText("1,810.25");
  await expect(displays.getByRole("button", { name: "Table" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await displays.getByRole("button", { name: "Bars" }).click();
  await expect(page.getByRole("img", { name: /Chart of/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("img", { name: /Chart of/ })).toBeVisible();

  await page.goto("/data");
  await expect(page.getByRole("link", { name: /Where it goes/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /My spending/ }).last()).toBeVisible();
});

test("a kept view gets another name, and leads back into its data without a model", async ({
  page,
}) => {
  await bring(page);
  await page.getByRole("button", { name: BY_CATEGORY }).first().click();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await page.getByRole("link", { name: "Open it" }).click();

  await page.getByRole("button", { name: "Rename" }).click();
  const name = page.getByRole("textbox", { name: "Name of the view" });
  await expect(name).toBeFocused();
  await name.fill("Something else");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Rename" })).toBeFocused();
  await page.getByRole("button", { name: "Rename" }).click();
  await name.fill("  Where the money goes ");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Save the name" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where the money goes");
  await expect(page.getByRole("button", { name: "Rename" })).toBeFocused();
  await expect(answer(page).getByRole("row", { name: /Home/ })).toContainText("1,810.25");

  // Nobody can be asked on this server, so nothing promises that.
  await expect(page.getByRole("link", { name: "Ask a follow-up" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open the data" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My spending");
  await expect(page.getByRole("heading", { name: "Where the money goes" })).toBeVisible();
  await expect(answer(page).getByRole("row", { name: /Home/ })).toContainText("1,810.25");
  await page.getByRole("button", { name: "Back to the overview" }).click();
  await expect(page.getByRole("region", { name: "At a glance" })).toBeVisible();
  await page.goto("/data");
  await expect(page.getByRole("link", { name: /Where the money goes/ })).toBeVisible();
});

test("a kept view counts what is new", async ({ page }) => {
  await bring(page);
  await page.getByRole("button", { name: BY_CATEGORY }).first().click();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await expect(page.getByText("Kept in your workspace.")).toBeVisible();

  await choose(page, `${FILE}\n2026-12-20,Fun,$1000.00`);
  await page.getByRole("combobox", { name: "Save as" }).selectOption({ index: 1 });
  await page.getByRole("combobox", { name: "Currency" }).selectOption("USD");
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(page.getByText("Version 2")).toBeVisible();
  await page.goto("/data");
  await page.getByRole("link", { name: /What is the total/ }).click();
  await expect(answer(page).getByRole("row", { name: /Fun/ })).toContainText("1,045");
});

test("a currency that nobody named is asked for, and nothing is added up before", async ({
  page,
}) => {
  await choose(page);
  await expect(page.getByText(/This can be read in two ways/)).toBeVisible();
  await page.getByRole("button", { name: "Import this data" }).click();
  const question = page.getByRole("form", { name: "How should MySide read these columns?" });
  await expect(question).toBeVisible();
  await expect(page.locator("main")).not.toContainText("2,056");
  await question.getByRole("button", { name: "Use these answers" }).click();
  await expect(question.getByRole("alert")).toContainText("Answer everything");
  await question.getByRole("combobox", { name: "Currency" }).selectOption("CAD");
  await question.getByRole("button", { name: "Use these answers" }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByRole("region", { name: "At a glance" })).toContainText("2,056 CAD");
  await expect(page.getByText("Version 2")).toBeVisible();
});

for (const [locale, width] of [
  ["en", 1440],
  ["ar", 390],
] as const) {
  test(`plain numbers are added up once somebody says that they can be, in ${locale}`, async ({
    page,
  }) => {
    const words = {
      en: {
        ...{ bring: "Import this data", ask: "How should MySide read these columns?" },
        ...{ glance: "At a glance", done: "Use these answers", total: /Total .*Nights/ },
      },
      ar: {
        ...{ bring: "استورد هذه البيانات", ask: "كيف يقرأ MySide هذه الأعمدة؟" },
        ...{ glance: "نظرة سريعة", done: "استخدم هذه الإجابات", total: /إجمالي .*Nights/ },
      },
    }[locale];
    await page.addInitScript((value) => localStorage.setItem("myside-locale", value), locale);
    await page.setViewportSize({ width, height: 900 });
    const stays = ["3,210", "2,104", "5,210", "1,305", "4,104", "2,210"];
    const rows = stays.map((numbers, index) => `2026-1${index % 3}-0${index + 1},Sea,${numbers}`);
    await choose(page, ["Arrived,View,Nights,Room", ...rows].join("\n"), "Stays.csv");
    await page.getByRole("button", { name: words.bring }).click();

    // Both are plain numbers. Only a person knows that nights add up and that room numbers do not.
    const question = page.getByRole("form", { name: words.ask });
    const glance = page.getByRole("region", { name: words.glance });
    await expect(glance).toBeVisible();
    await expect(glance).not.toContainText(words.total);
    const use = (name: string) => question.getByRole("group", { name }).getByRole("combobox");
    await use("Nights").selectOption("quantity");
    await use("Room").selectOption("text");
    await expectAccessible(page);
    await expectFits(page);
    await question.getByRole("button", { name: words.done }).click();
    await expect(question).toHaveCount(0);
    const total = glance.getByRole("listitem").filter({ hasText: words.total }).first();
    await expect(total).toContainText(/17|١٧/);
    // The rooms can be a way to group, never something to add up.
    await expect(glance).not.toContainText(/(Total|إجمالي) .\u2068Room/);
  });
}

test("deleting takes the kept views too, and asks first", async ({ page }) => {
  await bring(page);
  const address = page.url();
  await page.getByRole("button", { name: BY_CATEGORY }).first().click();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await expect(page.getByText("Kept in your workspace.")).toBeVisible();
  await page.getByRole("button", { name: "Delete this data" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("button", { name: "Delete this data" }).click();
  const refused: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) refused.push(response.url());
  });
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL(/\/data$/);
  await expect(page.getByText("Nothing of your own here yet.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Views you kept" })).toHaveCount(0);
  // The page that is left does not ask for it once more.
  await page.waitForLoadState("networkidle");
  expect(refused).toEqual([]);
  await page.goto(address);
  await expect(page.getByText("Your data could not be loaded.")).toBeVisible();
});

test("somebody else finds neither the data nor the views, and sharing gives only a part", async ({
  page,
  context,
}) => {
  await bring(page);
  const secret = page.url();
  await choose(page, FILE, "Shared spending.csv");
  await page.getByRole("combobox", { name: "Currency" }).selectOption("USD");
  await page.getByRole("combobox", { name: "Privacy" }).nth(1).selectOption("internal");
  await page.getByRole("checkbox", { name: /Share this data/ }).check();
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(page.getByText("Shared by you", { exact: true })).toBeVisible();

  await signIn(context, "baker");
  await page.goto("/data");
  await expect(page.getByRole("link", { name: /Shared spending/ })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("My spending");
  await page.goto(secret);
  await expect(page.getByText("Your data could not be loaded.")).toBeVisible();
  await page.goto("/data");
  await page.getByRole("link", { name: /Shared spending/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shared spending");
  await expect(page.getByText("Shared with you", { exact: true })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/Amount|USD/);
  await expect(page.getByRole("button", { name: "Delete this data" })).toHaveCount(0);
});

for (const name of [
  "Personal expenses",
  "Freelance clients and payments",
  "Marketing campaigns",
  "عقارات للبيع",
  "Recruitment",
  "Shipments",
]) {
  test(`the example "${name}" has an overview and questions of its own`, async ({ page }) => {
    await page.goto("/data");
    await page.getByRole("link", { name }).click();
    const glance = page.getByRole("region", { name: "At a glance" });
    await expect(glance.getByRole("listitem").first()).toBeVisible();
    await glance
      .getByRole("button", { name: /Look closer/ })
      .last()
      .click();
    await expect(page.getByText("How this was calculated")).toBeVisible();
    await page.getByRole("button", { name: "Back to the overview" }).click();
    await expect(glance).toBeVisible();
  });
}

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["en-US", "dark"],
  ["ar-EG", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });
    const isArabic = locale === "ar-EG";

    test("the personal workspace is accessible and fits every screen", async ({ page }) => {
      await page.goto("/data");
      await expect(page.locator("html")).toHaveAttribute("dir", isArabic ? "rtl" : "ltr");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        isArabic ? "مساحة عملك" : "Your workspace",
      );
      await expectAccessible(page);
      const fits = async () => {
        for (const width of [1280, 390, 320]) {
          await page.setViewportSize({ width, height: 800 });
          await expectFits(page);
        }
        await page.setViewportSize({ width: 1280, height: 800 });
      };
      await fits();

      // Left open on purpose, so that the question about the currency is on the page.
      await choose(page);
      await expectAccessible(page);
      await fits();
      await page.locator('button[type="submit"]').click();
      await expect(page.getByRole("form")).toBeVisible();
      await expect(page.getByRole("heading", { level: 3 }).first()).toBeVisible();
      await expectAccessible(page);
      await fits();

      await page.goto("/data/example-expenses");
      await page
        .getByRole("button", {
          name: isArabic ? /اعرض التفاصيل.*Category/ : /Look closer.*Category/,
        })
        .first()
        .click();
      await expect(page.getByRole("table").first()).toBeVisible();
      await expectAccessible(page);
      await page
        .getByRole("button", { name: isArabic ? "احتفظ بهذا العرض" : "Keep this view" })
        .click();
      await expectAccessible(page);
      await fits();
      await page.getByRole("main").locator('form button[type="submit"]').click();
      await page.getByRole("link", { name: isArabic ? "افتحه" : "Open it" }).click();
      await expect(page).toHaveURL(/\/data\/views\//);
      await expect(page.getByRole("img")).toBeVisible();
      await expectAccessible(page);
      await fits();
    });
  });
}

test.describe("with a scripted model", () => {
  test.use({ hasModel: true });

  test("a typed question goes on from a suggestion, and its answer can be kept", async ({
    page,
    providers,
  }) => {
    await bring(page);
    await page.getByRole("button", { name: BY_CATEGORY }).first().click();
    await expect(answer(page)).toBeVisible();
    expect(providers.requests).toEqual([]);

    providers.will("plan_query", {
      kind: "summary",
      where: [{ field: "Date", op: "between", from: "2026-10-01", to: "2026-10-31" }],
      groupBy: [{ field: "Category" }],
      measures: [{ as: "total", op: "sum", field: "Amount" }],
    });
    await page.getByRole("textbox").fill("Only October");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Only October" })).toBeVisible();
    await expect(answer(page).getByRole("row", { name: /Food/ })).toContainText("120.50");
    // It knew the plan before, and no value of this private file.
    const sent = providers.requests.join();
    expect(sent).toContain("previousPlan");
    expect(sent).not.toMatch(/900\.25|1810|Home/);

    await page.getByRole("button", { name: "Keep this view" }).click();
    await page.getByRole("button", { name: "Keep", exact: true }).click();
    await page.getByRole("link", { name: "Open it" }).click();
    await expect(page.getByText(/This view is about fixed days/)).toBeVisible();
    await expect(answer(page).getByRole("row", { name: /Home/ })).toContainText("900.25");
  });
});
