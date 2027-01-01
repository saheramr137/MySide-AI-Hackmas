import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * What an answer says, how it goes on, and how the chart, the table and their order belong together. The engine and the sentences are the
 * real ones. Only the plans, which a model would propose, are scripted. The numbers were added up by hand from the example table.
 */

test.use({ hasModel: true });

/** What a model has to say about a division whose words are not the name of the column. */
const IN_ARABIC = [{ field: "Channel", said: "لكل قناة", names: ["channel", "قناة"], orElse: [] }];
const byLeads = {
  kind: "summary",
  groupBy: [{ field: "Channel" }],
  measures: [
    { as: "money", op: "sum", field: "Spend (EGP)" },
    { as: "found", op: "sum", field: "Leads" },
  ],
  sort: [{ by: "found", direction: "desc" }],
};

async function ask(page: Page, text: string) {
  await page.getByRole("textbox").fill(text);
  await page.getByRole("textbox").press("Enter");
}
const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
};
const shoot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test("the agent says the answer, and goes on from it without asking a model", async ({
  page,
  providers,
}, { project }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/data/example-campaigns");
  providers.will("plan_query", byLeads);
  await ask(page, "Spend and leads for each channel, most leads first");
  const log = page.getByRole("log");
  await expect(log).toContainText(/highest total \u2068Leads\u2069 is 551 for \u2068Search\u2069/);
  await expect(log).toContainText("1 record has no \u2068Leads\u2069");
  await expect(log).not.toContainText("in your workspace");
  await shoot(page, `${project.name}-answer`);

  // The chart shows what the lines are ranked by, and the person can look at the other result.
  await expect(page.getByRole("img", { name: /^Chart of Total Leads/ })).toBeVisible();
  await expect(page.getByText("Ranked by Total Leads, highest first")).toBeVisible();
  const lines = page.getByRole("region", { name: "Answer", exact: true }).getByRole("rowheader");
  await expect(lines).toHaveText(["Search", "Social", "Email", "Print", "Radio"]);
  await page
    .getByRole("group", { name: "Show in the chart" })
    .getByRole("button", { name: "Total Spend (EGP)" })
    .click();
  await expect(page.getByRole("img", { name: /^Chart of Total Spend/ })).toBeVisible();
  await expect(page.getByText("The order is still by Total Leads.")).toBeVisible();
  await expect(lines).toHaveText(["Search", "Social", "Email", "Print", "Radio"]);
  await expect(page.getByRole("columnheader", { name: /Leads/ })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await expectAccessible(page);
  await shoot(page, `${project.name}-other-result`);

  const before = providers.requests.length;
  const next = log.getByRole("list", { name: "Go on from here" }).getByRole("button");
  const text = (await next.first().innerText()).trim();
  await next.first().click();
  await expect(log.getByRole("article")).toHaveCount(2);
  await expect(log.getByRole("article").last()).toContainText(text);
  await expect(log.getByRole("article").last()).toContainText(/\d/);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(providers.requests).toHaveLength(before);
  await shoot(page, `${project.name}-next`);
});

test("an answer is in the language of the question, also on a page in another one", async ({
  page,
  providers,
}, { project }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/data/example-campaigns");
  providers.will("plan_query", {
    ...byLeads,
    groupBy: IN_ARABIC,
    where: [{ field: "Started", op: "between", from: "2026-11-01", to: "2026-11-30" }],
  });
  await ask(page, "عايز المصاريف والعملاء لكل قناة في نوفمبر 2026، الأعلى عملاء الأول");
  const said = page.getByRole("log").locator("[lang=ar]").first();
  await expect(said).toContainText("في نوفمبر 2026");
  await expect(said).toContainText("171");
  await expect(said).toHaveAttribute("dir", "rtl");
  await expectAccessible(page);
  await shoot(page, `${project.name}-arabic-question`);
});

for (const [locale, open] of [
  ["en-US", "Ask about this data"],
  ["ar-EG", "اسأل عن هذه البيانات"],
] as const) {
  test.describe(locale, () => {
    test.use({ locale });

    test("on a phone the answer is on the page in words, and fits", async ({ page, providers }, {
      project,
    }) => {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto("/data/example-campaigns");
        await page.getByRole("button", { name: open }).click();
        providers.will("plan_query", {
          ...byLeads,
          ...(locale === "ar-EG" && { groupBy: IN_ARABIC }),
        });
        await ask(
          page,
          locale === "ar-EG" ? "المصاريف والعملاء لكل قناة" : "Spend and leads by channel",
        );
        // The sheet has closed, because the answer is behind it.
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(
          page.getByText(locale === "ar-EG" ? /٥٥١/ : /highest total .* is 551/).first(),
        ).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBe(0);
        await expectAccessible(page);
        await shoot(page, `${project.name}-${locale}-${String(width)}`);
      }
    });
  });
}
