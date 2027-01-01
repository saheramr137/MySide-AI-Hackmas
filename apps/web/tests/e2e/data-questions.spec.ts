import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * Questions about data with the real engine and agent. Only what the model "says" is scripted. No reply here comes
 * from a real model.
 */

test.use({
  hasModel: true,
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

const byChannel = {
  kind: "summary",
  groupBy: [{ field: "Channel" }],
  measures: [{ as: "total_spend", op: "sum", field: "Spend (EGP)" }],
  sort: [{ by: "total_spend", direction: "desc" }],
};

async function ask(page: Page, text: string) {
  await page.getByRole("textbox").fill(text);
  await page.getByRole("textbox").press("Enter");
}

const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
};

test("a question that is stopped comes back into the box, and is not asked again", async ({
  page,
}) => {
  let asked = 0;
  // The agent never answers.
  await page.route("**/api/datasets/query", () => void asked++);
  await page.goto("/data/example-campaigns");
  await ask(page, "How much did we spend?");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
  await expect(page.getByRole("textbox")).toHaveValue("How much did we spend?");
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
  expect(asked).toBe(1);
});

test("choose data, ask, see how it was calculated, and go on from there", async ({
  page,
  providers,
}) => {
  await page.goto("/orders");
  await page.getByRole("link", { name: "Data" }).click();
  await page.getByRole("link", { name: "Personal expenses" }).click();
  await page.getByRole("combobox").selectOption("Marketing campaigns");
  await expect(page).toHaveURL(/example-campaigns/);

  providers.will("plan_query", byChannel);
  await ask(page, "How much did we spend in each channel?");
  const result = page.getByRole("region", { name: "Answer" });
  await expect(result.getByRole("row", { name: /Search/ })).toContainText("54,800.85");
  await expect(page.getByText("12 of the 12 records that you can see were used.")).toBeVisible();

  providers.will("plan_query", {
    ...byChannel,
    where: [{ field: "Started", op: "between", from: "2026-11-01", to: "2026-11-30" }],
  });
  await ask(page, "Only November");
  await expect(page.getByRole("heading", { name: "Only November" })).toBeVisible();
  await expect(result.getByRole("row", { name: /Search/ })).toContainText("15,900");
  // The server remembered the last plan. The browser sent only words and IDs.
  expect(providers.requests.at(-1)).toContain("previousPlan");
  // No record has ever gone to the model.
  expect(providers.requests.join()).not.toContain("Student offer");
  expect(providers.requests.join()).not.toContain("12400.5");
});

test("a kept view is where the next question begins, also after a reload", async ({
  page,
  providers,
}) => {
  await page.goto("/data/example-campaigns");
  providers.will("plan_query", byChannel);
  await ask(page, "How much did we spend in each channel?");
  const result = page.getByRole("region", { name: "Answer", exact: true });
  await expect(result.getByRole("row", { name: /Search/ })).toContainText("54,800.85");
  await page.getByRole("group", { name: "Show as" }).getByRole("button", { name: "Table" }).click();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await page.getByRole("textbox", { name: "Name of the view" }).fill("Spend by channel");
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await page.getByRole("link", { name: "Open it" }).click();
  await expect(page).toHaveURL(/\/data\/views\//);

  await page.getByRole("link", { name: "Ask a follow-up" }).click();
  await expect(page).toHaveURL(/\/data\/example-campaigns$/);
  await expect(page.getByRole("heading", { name: "Spend by channel" })).toBeVisible();
  await page.reload();
  await expect(result.getByRole("row", { name: /Search/ })).toContainText("54,800.85");
  // Once, and in the way that the person has chosen for it.
  await expect(page.getByRole("log").getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("img", { name: /Chart of/ })).toHaveCount(0);
  const before = providers.requests.length;

  providers.will("plan_query", {
    ...byChannel,
    where: [{ field: "Started", op: "between", from: "2026-11-01", to: "2026-11-30" }],
  });
  await ask(page, "Only November");
  await expect(result.getByRole("row", { name: /Search/ })).toContainText("15,900");
  expect(providers.requests).toHaveLength(before + 1);
  expect(providers.requests.at(-1)).toContain("previousPlan");
  // The name of the view is the person's own, and no model needs it.
  expect(providers.requests.join()).not.toContain("Spend by channel");
});

test("a word that could be several values is settled by a choice", async ({ page, providers }) => {
  await page.goto("/data/example-invoices");
  const plan = {
    kind: "summary",
    where: [{ field: "Client", op: "equals", value: "Nile" }],
    measures: [{ as: "total", op: "sum", field: "Amount" }],
  };
  providers.will("plan_query", plan);
  await ask(page, "How much did Nile get?");
  const choice = page.getByRole("log").getByRole("button", { name: "Nile Studio" });
  await expect(choice).toBeVisible();
  providers.will("plan_query", plan);
  await choice.click();
  // Alone, as the figure. The agent says it in a sentence as well.
  await expect(page.getByText("5,435.70 EUR", { exact: true })).toBeVisible();
});

test("what a person may not see looks as if it did not exist", async ({ page, providers }) => {
  await page.goto("/data/example-candidates");
  providers.will("plan_query", {
    kind: "records",
    select: ["Candidate", "Expected salary"],
  });
  providers.will("decline", { reason: "not_available" });
  await ask(page, "What does Candidate 03 want to earn?");
  await expect(page.getByRole("log")).toContainText(/have access to it/);
  await expect(page.getByText("30,000")).toHaveCount(0);
});

test("a failing model is reported, and the question can be sent again", async ({
  page,
  providers,
}) => {
  await page.goto("/data/example-campaigns");
  await ask(page, "Leads for each channel");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await expect(page.getByRole("region", { name: "Answer" })).toHaveCount(0);
  providers.will("plan_query", {
    kind: "summary",
    groupBy: [{ field: "Channel" }],
    measures: [{ as: "leads", op: "sum", field: "Leads" }],
  });
  await again.click();
  const result = page.getByRole("region", { name: "Answer" });
  await expect(result.getByRole("row", { name: /Search/ })).toContainText("551");
});

test.describe("with a microphone", () => {
  test.use({
    hasSpeech: true,
  });

  test("a spoken question can be checked before it is sent", async ({ page, providers }) => {
    providers.speech.transcript = "Spend for each channel";
    await page.goto("/data/example-campaigns");
    await page.getByRole("button", { name: "Speak" }).click();
    await expect(page.getByRole("timer")).toHaveText("0:01");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("textbox")).toHaveValue("Spend for each channel");
    expect(providers.requests).toEqual([]);
    providers.will("plan_query", byChannel);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Answer" })).toBeVisible();
  });

  test("a word that was misheard is asked about, and one press settles it", async ({
    page,
    providers,
  }) => {
    providers.speech.transcript = "total spend for each shan null";
    providers.speech.unsure = ["shan", "null"];
    await page.goto("/data/example-campaigns");
    const language = page.getByRole("combobox", { name: "Language you speak" });
    await language.selectOption("English");
    await page.getByRole("button", { name: "Speak" }).click();
    await expect(page.getByRole("timer")).toHaveText("0:01");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/hard to hear: “shan”, “null”/)).toBeVisible();
    expect(providers.speech.languages).toEqual(["en"]);

    // A model that chooses something, because something has to be chosen.
    const wrong = {
      field: "Campaign",
      said: "shan null",
      names: ["campaign"],
      orElse: ["Channel"],
    };
    providers.will("plan_query", { ...byChannel, groupBy: [wrong] });
    await page.keyboard.press("Enter");
    await expect(page.getByText(/I'm not sure what .*shan null.* means here/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Answer" })).toHaveCount(0);
    expect(providers.requests).toHaveLength(1);

    const right = { field: "Channel", said: "Channel", names: ["channel"], orElse: [] };
    providers.will("plan_query", { ...byChannel, groupBy: [right] });
    await page.getByRole("button", { name: /^By .*Channel/ }).click();
    await expect(page.getByRole("region", { name: "Answer" })).toContainText("Search");
  });
});

test.describe("with a microphone, in Arabic", () => {
  test.use({ hasSpeech: true, locale: "ar-EG" });

  test("the page listens for Egyptian Arabic, and finds a column by its sound", async ({
    page,
    providers,
  }) => {
    providers.speech.transcript = "اجمالي الصرف لكل قناطاعلان";
    await page.goto("/data/example-campaigns");
    await page.getByRole("button", { name: "تحدث" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await page.getByRole("button", { name: "تم" }).click();
    await expect(page.getByRole("textbox")).toHaveValue(providers.speech.transcript);
    expect(providers.speech.languages).toEqual(["ar-EG"]);
    const names = ["channel", "قناة إعلان", "قناة"];
    const understood = { field: "Channel", said: "لكل قناطاعلان", names, orElse: [] };
    providers.will("plan_query", { ...byChannel, groupBy: [understood] });
    await page.keyboard.press("Enter");
    await expect(page.getByText(/فهمت إن .*قناطاعلان.* معناها .*Channel/)).toBeVisible();
    expect(providers.requests).toHaveLength(1);
  });
});

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["en-US", "dark"],
  ["ar-EG", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("an answer is accessible and fits every screen", async ({ page, providers }, info) => {
      const shot = (name: string) =>
        process.env.SHOTS
          ? page.screenshot({
              path: `${process.env.SHOTS}/${info.project.name}-${locale}-${colorScheme}-${name}.png`,
              fullPage: true,
            })
          : undefined;
      await page.goto("/data/example-campaigns");
      await page.setViewportSize({ width: 1440, height: 1000 });
      await expect(page.getByRole("textbox")).toBeVisible();
      await expectAccessible(page);
      await shot("empty");

      providers.will("plan_query", byChannel);
      await ask(page, "Spend for each channel");
      await expect(page.getByRole("figure").or(page.getByRole("img")).first()).toBeVisible();
      await expectAccessible(page);
      await shot("bars");

      providers.will("plan_query", {
        kind: "summary",
        groupBy: [{ field: "Started", bucket: "month" }],
        measures: [{ as: "leads", op: "sum", field: "Leads" }],
      });
      await ask(page, "Leads by month");
      await expect(page.getByRole("heading", { name: "Leads by month" })).toBeVisible();
      await expectAccessible(page);
      await shot("line");

      providers.will("plan_query", {
        kind: "summary",
        measures: [
          { as: "spend", op: "sum", field: "Spend (EGP)" },
          {
            as: "cost_per_lead",
            op: "ratio",
            of: { op: "sum", field: "Spend (EGP)" },
            per: { op: "sum", field: "Leads" },
          },
        ],
        compare: {
          field: "Started",
          current: { from: "2026-11-01", to: "2026-11-30" },
          previous: { from: "2026-10-01", to: "2026-10-31" },
        },
      });
      await ask(page, "Compare November with October");
      await expect(page.getByRole("heading", { name: "Compare November" })).toBeVisible();
      await expectAccessible(page);
      await shot("cards");

      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 800 });
        await noSidewaysScroll(page);
        await shot(String(width));
      }
    });

    test("currencies stay apart and missing values are not zero", async ({
      page,
      providers,
    }, info) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/data/example-listings");
      await page
        .getByRole("button", {
          name: locale === "ar-EG" ? "اسأل عن هذه البيانات" : "Ask about this data",
        })
        .click();
      providers.will("plan_query", {
        kind: "summary",
        groupBy: [{ field: "المنطقة" }],
        measures: [{ as: "total_price", op: "sum", field: "السعر" }],
      });
      await ask(page, "إجمالي السعر في كل منطقة");
      // The answer closes the sheet, because it is behind it.
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const row = page.getByRole("row", { name: /الزمالك/ });
      await expect(row).toContainText("USD");
      await expect(row).toContainText("EGP");
      await expect(page.getByRole("img")).toHaveCount(0);
      await noSidewaysScroll(page);
      await expectAccessible(page);
      if (process.env.SHOTS) {
        await page.screenshot({
          path: `${process.env.SHOTS}/${info.project.name}-${locale}-${colorScheme}-listings.png`,
          fullPage: true,
        });
      }
    });
  });
}
