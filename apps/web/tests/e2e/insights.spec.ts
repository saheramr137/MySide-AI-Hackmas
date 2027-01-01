import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * What is worth a closer look, and its pictures. The table is about visits to three wards: of 60 known waiting times 15 are over an hour, and 9 of them in
 * one ward. No model takes part.
 */

const WARDS = [
  { name: "North", over: 2, within: 18 },
  { name: "South", over: 4, within: 16 },
  { name: "West", over: 9, within: 11 },
];
const ROWS = WARDS.flatMap(({ name, over, within }) =>
  Array.from({ length: over + within }, (_, index) => [
    // Up to the last day, so that the whole month is compared with the whole one before.
    `2026-12-${String(index === 0 ? 31 : (index % 28) + 1).padStart(2, "0")}`,
    name,
    ["Phone", "Desk", "Online"][index % 3] ?? "",
    index < over ? "75" : "20",
    "EGP 40",
  ]),
);
/** The month before: fewer in the west, and more in the north. */
const BEFORE = [
  ...Array.from({ length: 24 }, (_, index) => ["North", index] as const),
  ...Array.from({ length: 20 }, (_, index) => ["South", index] as const),
  ...Array.from({ length: 8 }, (_, index) => ["West", index] as const),
].map(([name, index]) => [
  `2026-11-${String((index % 30) + 1).padStart(2, "0")}`,
  name,
  ["Phone", "Desk", "Online"][index % 3] ?? "",
  "20",
  "EGP 40",
]);
const FILE = [["Day", "Ward", "Booked by", "Waiting minutes", "Fee"], ...BEFORE, ...ROWS]
  .map((row) => row.join(","))
  .join("\n");

async function bring(page: Page): Promise<string> {
  const read = (await (
    await page.request.post("/api/datasets/imports", {
      headers: { "content-type": "text/csv" },
      data: FILE,
    })
  ).json()) as { importId: string; columns: { index: number; name: string }[] };
  const confirmed = await page.request.post(`/api/datasets/imports/${read.importId}/confirm`, {
    data: {
      ...{ actionId: randomUUID(), title: "Visits", replaces: null, shared: false },
      columns: read.columns.map(({ index, name }) => ({
        ...{ index, name, fieldClass: "internal" },
        reading: name === "Waiting minutes" ? "number" : "auto",
      })),
    },
  });
  return ((await confirmed.json()) as { id: string }).id;
}
const main = (page: Page) => page.getByRole("main");
/** Names of columns and values stand between invisible marks that keep their direction. */
const said = (text: string) =>
  new RegExp(
    text
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      // An amount and its currency stay on one line.
      .replace(/ /g, "[\u2066-\u2069]*[ \u00a0][\u2066-\u2069]*"),
  );
async function tell(page: Page, text: string) {
  await page.getByRole("textbox").fill(text);
  await page.keyboard.press("Enter");
}
async function remember(page: Page, text: string) {
  await tell(page, text);
  const asked = page
    .getByRole("group")
    .filter({ has: page.getByRole("checkbox") })
    .last();
  await asked.getByRole("button", { name: /Remember and apply|تذكّر وطبّق/ }).click();
  await expect(asked.getByRole("button", { name: /Remember and apply|تذكّر وطبّق/ })).toHaveCount(0);
}
const RULE =
  "Flag waiting minutes over 60 in December 2026, counted by ward. I prefer charts and short answers.";

test("where exceptions come together is said with its rate and its share, and leads on", async ({
  page,
}) => {
  const id = await bring(page);
  await page.goto(`/data/${id}?view=briefing`);
  await remember(page, RULE);
  await page.goto(`/data/${id}?view=briefing`);

  const closer = main(page).getByRole("region", { name: "Worth a closer look" });
  await expect(closer).toContainText(
    said(
      "West has 9 of the 15, which is 60% of all of them. Of its own 20 known values 45% are over the limit, against 15% elsewhere.",
    ),
  );
  await expect(closer).toContainText("It is not only a matter of size");
  // Both divisions at once, with the exact numbers.
  const grid = main(page)
    .getByRole("img")
    .filter({ has: page.locator("tbody") });
  await expect(grid.locator("tbody tr")).toHaveCount(3);
  await expect(grid.locator("tbody")).toContainText("West");

  await closer.getByRole("button", { name: "Show it" }).click();
  await expect(main(page).getByRole("heading", { name: "Exceptions" })).toBeVisible();
  const west = main(page).getByRole("button", { name: /West/ });
  await expect(west).toContainText("Concentrated here");
  await expect(west).toContainText("9 of 20");
  await expect(west).toContainText("45% here");
  await expect(west).toContainText("60% of all");

  // The agent says it as well, and offers the way into it. What was asked is not offered again.
  const panel = page.getByRole("complementary").last();
  await panel.getByRole("button", { name: "What should I pay attention to?" }).click();
  const log = page.getByRole("log");
  await expect(log).toContainText(said("West has 9 of the 15"));
  const behind = /What is behind .*West.*, by .*Booked by/;
  const next = log.getByRole("button", { name: behind });
  await expect(next).toBeVisible();
  await expect(panel.getByRole("button", { name: "What should I pay attention to?" })).toHaveCount(
    0,
  );
  await next.click();
  await expect(main(page).getByRole("region", { name: "Answer" })).toBeVisible();
  await expect(panel.getByRole("button", { name: behind })).toHaveCount(0);
});

test("a change is drawn from the one total to the other, and says who made it", async ({
  page,
}) => {
  const id = await bring(page);
  await page.goto(`/data/${id}?view=compare`);
  // Visits cost the same, so that the fees count them: 24, 20 and 8 before, and 20 of each now.
  const steps = main(page).getByRole("figure").filter({ hasText: "How it got there" });
  await expect(steps).toContainText(said("West made the biggest difference: up 480 EGP."));
  await expect(steps).toContainText(said("North went the other way: down 160 EGP."));
  await expect(steps.getByRole("img")).toContainText(said("2,080 EGP"));
  await expect(steps.getByRole("img")).toContainText(said("2,400 EGP"));
  // The same as a table, for whoever likes exact figures.
  await main(page).getByRole("button", { name: "Show as a table" }).click();
  await expect(steps).toHaveCount(0);
  await expect(main(page).getByRole("table").first()).toContainText("West");
});

for (const locale of ["en-US", "ar-EG"]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${locale} ${colorScheme}`, () => {
      test.use({ locale, colorScheme });
      test("the new pictures are accessible and fit every screen", async ({ page }) => {
        const id = await bring(page);
        await page.goto(`/data/${id}`);
        await remember(page, RULE);
        for (const view of ["briefing", "exceptions", "compare"]) {
          await page.goto(`/data/${id}?view=${view}`);
          await expect(main(page).locator("#view-title")).toBeVisible();
          for (const width of [1440, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 900 });
            const over = await page.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect([view, width, over]).toEqual([view, width, 0]);
          }
          const { violations } = await new AxeBuilder({ page }).analyze();
          expect(
            violations.map(({ id: rule, nodes }) => [view, rule, nodes[0]?.html.slice(0, 200)]),
          ).toEqual([]);
          await page.setViewportSize({ width: 1440, height: 900 });
        }
      });
    });
  }
}
