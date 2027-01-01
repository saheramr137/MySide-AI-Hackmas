import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

test.use({ as: null, visitorDemos: true });

const WORDS = {
  en: {
    ...{
      start: "Try the live demo",
      operator: "Team operator",
      arrive: "Let an urgent order arrive",
    },
    ...{ batches: "Show batches of 7", full: "Only show full batches", keep: "Keep this view" },
    ...{ risk: "Your view now hides urgent work.", use: "Use the safer version" },
    agent: "Change how this looks",
  },
  ar: {
    ...{ start: "جرّب MySide الآن", operator: "مسؤول التشغيل", arrive: "استقبل طلبًا عاجلًا" },
    ...{ batches: "دفعات سعتها 7", full: "اعرض الدفعات الممتلئة فقط", keep: "الاحتفاظ بهذا العرض" },
    ...{ risk: "عرضك يخفي الآن عملًا عاجلًا.", use: "استخدم الصيغة الأكثر أمانًا" },
    agent: "غيّر طريقة العرض",
  },
};

/** The operator keeps a view that hides nothing, because the 14 units fill two batches of seven. */
async function keepFullTraysOfSeven(page: Page, words: (typeof WORDS)["en"]) {
  await page.goto("/orders");
  await page.getByRole("button", { name: words.start }).click();
  await page.getByRole("button", { name: words.operator, exact: true }).click();
  await expect(page.getByRole("button", { name: words.operator, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  for (const request of [words.batches, words.full]) {
    // On a phone, the agent is behind a bar.
    if ((page.viewportSize()?.width ?? 0) < 1024) {
      await page.getByRole("button", { name: words.agent }).click();
    }
    await page.getByRole("textbox").fill(request);
    await page.getByRole("textbox").press("Enter");
    await page.getByRole("button", { name: words.keep }).click();
    await expect(page.getByRole("button", { name: words.keep })).toHaveCount(0);
  }
}

test("an urgent order arrives, and MySide warns the person whose view would hide it", async ({
  page,
  context,
}) => {
  await keepFullTraysOfSeven(page, WORDS.en);
  await expect(page.getByRole("alert")).toHaveCount(0);

  // It arrives in the owner's tab, and the other person has done nothing.
  const owner = await context.newPage();
  await owner.goto("/orders?demo=owner");
  await owner.getByRole("button", { name: WORDS.en.arrive }).click();
  await expect(owner.getByText("New order: 3 units for Layla, due at 5:05 PM.")).toBeVisible();
  await expect(owner.getByRole("button", { name: WORDS.en.arrive })).toHaveCount(0);
  await expect(owner.getByRole("alert")).toHaveCount(0);

  const warning = page.getByRole("alert");
  await expect(warning).toContainText(WORDS.en.risk, { timeout: 10_000 });
  await expect(warning).toContainText("Out of sight: 3 units for Layla");
  await expect(warning).toContainText("17 of 17 visible");
  // Also when the person is looking at something else.
  await page.getByRole("link", { name: "Tasks" }).click();
  await expect(warning).toContainText("Your view of the orders can't be used safely any more.");
  await warning.getByRole("link", { name: "Open the orders" }).click();
  // Nothing has changed until the person says so.
  await expect(page.getByText(/^Current view: full batches only/)).toBeVisible();
  await warning.getByRole("button", { name: WORDS.en.use }).click();
  await expect(page.getByRole("heading", { name: "Batch 3" })).toBeVisible();
  await expect(warning).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Batch 3" })).toBeVisible();
  // The owner's own view has stayed the same.
  await expect(owner.getByRole("table", { name: "Orders" })).toBeVisible();
});

for (const [locale, colorScheme, width] of [
  ["en-US", "light", 320],
  ["ar-EG", "dark", 390],
  ["ar-EG", "light", 1280],
] as const) {
  test(`the warning is accessible and fits: ${locale} ${colorScheme} ${width}`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      ...{ baseURL, locale, colorScheme, reducedMotion: "reduce" },
      viewport: { width, height: 800 },
    });
    const page = await context.newPage();
    const words = locale === "ar-EG" ? WORDS.ar : WORDS.en;
    await keepFullTraysOfSeven(page, words);
    await page.getByRole("button", { name: words.arrive }).click();
    await expect(page.getByRole("alert")).toContainText(words.risk, { timeout: 10_000 });
    // On a phone the line has room for two deadlines, and the third must not disappear.
    await expect(page.getByText(/Also due: 3 units for Layla|ومواعيد أخرى: .*Layla/)).toBeVisible({
      visible: width < 1024,
    });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id }) => id)).toEqual([]);
    const overflow = () => document.documentElement.scrollWidth - window.innerWidth;
    expect(await page.evaluate(overflow)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: words.use }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await context.close();
  });
}
