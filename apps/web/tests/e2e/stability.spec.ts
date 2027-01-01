import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * What a person must be able to rely on, whatever they do: every page can be left, only the panels scroll, and a page that fails
 * says so. There is no model on these servers.
 */

const DATASET = "/data/example-campaigns";
const WORDS = {
  "en-US": {
    pages: { data: "Your workspace", orders: "Orders", tasks: "Tasks", settings: "Settings" },
    dataset: "Marketing campaigns",
    back: "Back to the overview",
    closer: /^Look closer/,
    ask: "Ask about this data",
    thinking: "Trying it on your records…",
    failed: "This page stopped working.",
    retry: "Try again",
  },
  "ar-EG": {
    pages: { data: "مساحة عملك", orders: "الطلبات", tasks: "المهام", settings: "الإعدادات" },
    dataset: "Marketing campaigns",
    back: "العودة إلى النظرة السريعة",
    closer: /^اعرض التفاصيل/,
    ask: "اسأل عن هذه البيانات",
    thinking: "جارٍ تجربته على سجلاتك…",
    failed: "توقفت هذه الصفحة عن العمل.",
    retry: "إعادة المحاولة",
  },
} as const;
type PageName = keyof (typeof WORDS)["en-US"]["pages"];

const DESKTOP = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 600 },
];
const PHONE = { width: 390, height: 844 };

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const conversation = (page: Page) => page.getByRole("complementary").getByRole("region");
/** The questions that the server suggests for a dataset. */
const questions = (page: Page) =>
  page.getByRole("complementary").getByRole("listitem").getByRole("button");
const answer = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 }).first();

const open = (page: Page, name: PageName) =>
  page.getByRole("banner").locator(`a[href="/${name}"]`).click();

/** What is offered at first, in its order. What has just been answered is left out, so later a place in the list is no name for a question. */
const offered = new WeakMap<Page, string[]>();
async function openDataset(page: Page) {
  await page.goto(DATASET);
  await expect(page.getByRole("main").getByRole("heading", { level: 3 }).first()).toBeVisible();
  offered.delete(page);
}

/** Asks one of the suggested questions, and waits for its answer. */
async function choose(page: Page, index: number) {
  await expect(questions(page).first()).toBeVisible();
  const all = offered.get(page) ?? (await questions(page).allInnerTexts());
  offered.set(page, all);
  const text = all[index];
  if (text === undefined) throw new Error(`only ${all.length} are offered`);
  // It can also be what the last answer leads on to.
  await questions(page).filter({ hasText: text }).last().click();
  await expect(answer(page)).toHaveText(text);
}

/** How far the window itself can be scrolled. From 1024 px that is nowhere: the panels scroll. */
const spareHeight = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  );
const expectFramed = async (page: Page, where: string) => {
  expect(await spareHeight(page), `the window does not scroll: ${where}`).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
};
const expectNoSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
};

for (const locale of ["en-US", "ar-EG"] as const) {
  const words = WORDS[locale];

  test.describe(locale, () => {
    test.use({ locale, contextOptions: { reducedMotion: "reduce" } });

    test("every answer can be left for another one, and for the overview", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", ({ message }) => errors.push(message));
      await openDataset(page);
      for (const first of [0, 1, 2]) {
        for (const index of [first, first + 1]) await choose(page, index);
        await page.getByRole("button", { name: words.back }).click();
        await page.getByRole("button", { name: words.closer }).nth(first).click();
        await expect(page.getByRole("button", { name: words.back })).toBeVisible();
      }
      expect(errors).toEqual([]);
    });

    test("every answer can be left for any page and back, again and again", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", ({ message }) => errors.push(message));
      await openDataset(page);
      await choose(page, 0);
      for (const name of ["orders", "tasks", "settings", "data", "orders", "data"] as const) {
        await open(page, name);
        await expect(title(page)).toHaveText(words.pages[name]);
        await page.goBack();
        await expect(title(page)).toHaveText(words.dataset);
        await choose(page, 1);
      }
      expect(errors).toEqual([]);
    });

    for (const size of DESKTOP) {
      test(`at ${size.width} by ${size.height} only the panels scroll, each on its own`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        for (const path of ["/data", "/data/import", "/orders", "/tasks", "/settings"]) {
          await page.goto(path);
          await expect(title(page)).toBeVisible();
          await expectFramed(page, path);
        }

        await openDataset(page);
        await expectFramed(page, "the overview");
        const main = page.getByRole("main");
        const position = (panel: Locator) => panel.evaluate((box) => box.scrollTop);
        const rest = (panel: Locator) =>
          panel.evaluate((box) => Math.round(box.scrollHeight - box.clientHeight - box.scrollTop));

        // To the end of the page, and further: the rest of the workspace stays where it is.
        await main.hover();
        await page.mouse.wheel(0, 10_000);
        await expect.poll(() => rest(main)).toBeLessThanOrEqual(1);
        await page.mouse.wheel(0, 10_000);
        await expect(page.getByRole("navigation")).toBeInViewport({ ratio: 1 });
        await expectFramed(page, "the end of the overview");

        for (const index of [0, 1, 2, 3, 4, 5, 0, 1]) await choose(page, index);
        await expect(answer(page)).toBeInViewport();
        await expectFramed(page, "eight answers");

        // The conversation is much longer than its panel now. The page beside it does not move with it.
        const panel = conversation(page);
        const before = await position(main);
        await expect.poll(() => position(panel)).toBeGreaterThan(0);
        await panel.hover();
        await page.mouse.wheel(0, -10_000);
        await expect.poll(() => position(panel)).toBe(0);
        await page.mouse.wheel(0, 10_000);
        await expect.poll(() => rest(panel)).toBeLessThanOrEqual(1);
        expect(await position(main)).toBe(before);
        await expectFramed(page, "the end of the conversation");
      });
    }

    test("a long conversation with the agent scrolls inside its own panel", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/orders");
      const box = page.getByRole("complementary").getByRole("textbox");
      const asked = page.getByRole("log").getByText("Which orders are urgent?");
      for (let count = 1; count <= 8; count++) {
        await box.fill("Which orders are urgent?");
        await box.press("Enter");
        await expect(asked).toHaveCount(count);
        await expect(page.getByText(words.thinking)).toHaveCount(0);
      }
      const panel = conversation(page);
      expect(await panel.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(
        0,
      );
      await expect(asked.last()).toBeInViewport();
      await expect(box).toBeInViewport({ ratio: 1 });
      await expectFramed(page, "after eight requests");
    });

    test("on a phone the page scrolls, and the conversation stays in its sheet", async ({
      page,
    }) => {
      await page.setViewportSize(PHONE);
      await openDataset(page);
      await expectNoSidewaysScroll(page);
      // Nothing but the page's own content makes it long.
      const main = page.getByRole("main");
      const below = () =>
        main.evaluate(
          (box) =>
            document.documentElement.scrollHeight - box.getBoundingClientRect().bottom - scrollY,
        );
      expect(Math.abs(await below())).toBeLessThanOrEqual(1);

      for (const index of [0, 1, 2]) {
        await page.getByRole("button", { name: words.ask }).click();
        const question = page.getByRole("dialog").getByRole("listitem").getByRole("button");
        const text = await question.nth(index).innerText();
        await question.nth(index).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(answer(page)).toHaveText(text);
        await expectNoSidewaysScroll(page);
        expect(Math.abs(await below())).toBeLessThanOrEqual(1);
      }
      await open(page, "orders");
      await expect(title(page)).toHaveText(words.pages.orders);
    });

    test("a page that fails says so in words, keeps the details to itself, and can be left", async ({
      page,
    }) => {
      const fail = async () => {
        // Something that every answer needs breaks, as a new browser once broke it.
        await page.evaluate(() => {
          Element.prototype.scrollIntoView = () => {
            throw new Error("secret-detail-4711");
          };
        });
        await questions(page).first().click();
        await expect(title(page)).toHaveText(words.failed);
      };
      await openDataset(page);
      await fail();
      await expect(page).toHaveTitle(`${words.failed} | MySide AI`);
      await expect(title(page)).toBeFocused();
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar-EG" ? "rtl" : "ltr");
      await expect(page.locator("body")).not.toContainText(
        /secret-detail|Error|Unexpected|\.[jt]sx?\b|http/,
      );
      await expectAccessible(page);
      for (const size of [...DESKTOP, PHONE, { width: 320, height: 640 }]) {
        await page.setViewportSize(size);
        await expectNoSidewaysScroll(page);
        await expect(page.getByRole("button", { name: words.retry })).toBeInViewport({ ratio: 1 });
      }
      await page.setViewportSize({ width: 1280, height: 720 });

      // The same page again, with the same person.
      await page.getByRole("button", { name: words.retry }).click();
      await expect(title(page)).toHaveText(words.dataset);
      await expect(page).toHaveURL(new RegExp(`${DATASET}$`));
      await choose(page, 0);

      await openDataset(page);
      await fail();
      await page.getByRole("link", { name: words.pages.data, exact: true }).click();
      await expect(title(page)).toHaveText(words.pages.data);
      await expect(page).toHaveURL(/\/data$/);
    });
  });
}

test("a page whose files do not arrive says so, and works when they do", async ({ page }) => {
  for (const [path, file, heading] of [
    ["/settings", /settings-page/, "Settings"],
    ["/", /landing-page/, "AI that worksthe way you do."],
    ["/", /landing-chapters/, "AI that worksthe way you do."],
    ["/bakery", /landing-page/, "AI that worksthe way you do."],
  ] as const) {
    await page.route(file, (route) => route.abort());
    await page.goto(path);
    await expect(title(page)).toHaveText("This page stopped working.");
    await expect(page.locator("body")).not.toContainText(/import|module|http|Error/);
    await page.unroute(file);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(title(page)).toHaveText(heading);
  }
});

for (const size of [{ width: 1440, height: 900 }, PHONE]) {
  test(`a table opens without a jump, ${size.width} px wide`, async ({ page }) => {
    await page.setViewportSize(size);
    let arrive = () => {};
    const overview = new Promise<void>((resolve) => (arrive = resolve));
    await page.route("**/discovery", async (route) => {
      await overview;
      await route.continue();
    });
    await page.goto(DATASET);
    await expect(page.getByText("Looking at your data…")).toBeVisible();
    // What comes after the overview would be pushed away under the eyes of whoever reads it already.
    const columns = page.getByRole("heading", { name: "What you can ask about" });
    await expect(columns).toBeAttached();
    await expect(columns).not.toBeInViewport();
    arrive();
    await expect(page.getByRole("button", { name: /^Look closer/ }).first()).toBeVisible();
  });
}

for (const locale of ["en-US", "ar-EG"] as const) {
  test.describe(`on a small phone, ${locale}`, () => {
    test.use({ locale, viewport: { width: 320, height: 640 } });

    test("a new answer begins with its title, and the header of the page doesn't cover it", async ({
      page,
    }) => {
      await page.goto(DATASET);
      await page.getByRole("button", { name: WORDS[locale].closer }).last().click();
      await expect(page.getByText(WORDS[locale].back)).toBeVisible();
      await expect
        .poll(() =>
          answer(page).evaluate((line) => {
            const { left, top, width, height } = line.getBoundingClientRect();
            return line.contains(document.elementFromPoint(left + width / 2, top + height / 2));
          }),
        )
        .toBe(true);
    });
  });
}
