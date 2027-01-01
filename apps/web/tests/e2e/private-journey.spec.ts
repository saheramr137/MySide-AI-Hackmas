import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * Two people who have registered on their own, each with the same file, and nothing else in common. Everything goes through the screens: the real
 * sign-in against a stand-in for WorkOS, the import, and the replacement. The numbers were added up by hand. No model takes part.
 */

const HEADER = "Row ID,Period,Source,Net value (EGP),Contribution (EGP),Days";
const A = [
  "R1,2026-08-01,Direct,400,120,2",
  "R2,2026-08-31,Partner,600,180,4",
  "R3,2026-09-01,Direct,600,150,4",
  "R4,2026-09-07,Direct,300,60,6",
  "R5,2026-09-21,Partner,500,30,8",
  "R6,2026-09-30,Partner,0,0,",
];
const B = A.map((row) => row.replace("500,30,8", "500,105,8"));
const C = [...B, "R7,2026-10-01,Partner,500,100,3", "R8,2026-10-31,Direct,690,260,4"];

const main = (page: Page) => page.getByRole("main");
/** Names of columns and values stand between invisible marks that keep their direction, and amounts stay on one line. */
const said = (text: string) =>
  new RegExp(
    text
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/ /g, "[\u2066-\u2069]*[ \u00a0][\u2066-\u2069]*"),
  );
const signOut = async (page: Page) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page.getByRole("link", { name: "Create an account" })).toBeVisible();
};
async function enter(page: Page, person: string) {
  await page.goto("/data");
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByRole("link", { name: person, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your workspace");
}
async function bring(page: Page, rows: readonly string[], saveAs?: string): Promise<string> {
  await page.goto("/data/import");
  await page.locator('input[type="file"]').setInputFiles({
    ...{ name: "results.csv", mimeType: "text/csv" },
    buffer: Buffer.from([HEADER, ...rows].join("\n")),
  });
  // Whether a number counts something is for the person to say.
  await page.getByLabel("Read as").last().selectOption({ label: "An amount to add up" });
  if (saveAs) await page.getByLabel("Save as").selectOption({ label: saveAs });
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(page).toHaveURL(/\/data\/[0-9a-f-]{36}$/);
  return page.url();
}
async function tell(page: Page, text: string) {
  await page.getByRole("complementary").getByRole("textbox").fill(text);
  await page.keyboard.press("Enter");
}
const proposal = (page: Page) =>
  page.getByRole("group", { name: "Shall I remember this about you?" }).last();
const change = async (page: Page, view: string) => {
  await main(page).getByRole("button", { name: "Change view" }).click();
  await main(page)
    .getByRole("region", { name: "Change view" })
    .getByRole("button", { name: new RegExp(`^${view}`) })
    .click();
  await expect(main(page).getByRole("heading", { name: view, exact: true })).toBeVisible();
};

test.use({ as: null, hasBox: true, account: "open" });
test.setTimeout(90_000);

test("the first person: a target, what it changes, another file, and what moved since", async ({
  page,
}) => {
  await enter(page, "Salma");
  // Nothing is there, and nothing is made up. What they want can be said before the file comes.
  await expect(main(page)).toContainText("Nothing of your own here yet.");
  await expect(page.getByRole("complementary", { name: "MySide agent" })).toBeVisible();
  await expect(page.getByText("Team workspace")).toHaveCount(0);
  // Nor is a place kept for what cannot be there, while that is still on its way.
  await page.route("**/api/focus", () => undefined);
  await page.reload();
  await expect(main(page)).toContainText("Nothing of your own here yet.");
  await expect(main(page).locator("[aria-busy]")).toHaveCount(0);
  await page.unroute("**/api/focus");

  const address = await bring(page, A);
  await expect(main(page).getByRole("heading", { name: "At a glance" })).toBeVisible();
  await tell(
    page,
    "I'd like September 2026's contribution to reach 300 EGP a month, split by source. Short answers and charts please.",
  );
  await expect(proposal(page)).toContainText(
    said("Your monthly Contribution target for September 2026: 300 EGP"),
  );
  await expect(proposal(page)).toContainText("No AI model was asked.");

  // Cancelled, nothing is left of it.
  await proposal(page).getByRole("button", { name: "Cancel" }).click();
  await page.reload();
  await expect(main(page).getByRole("heading", { name: "At a glance" })).toBeVisible();

  // Tried once, the page changes and nothing is stored.
  await tell(
    page,
    "Track September 2026 total contribution against a monthly 300 EGP target. Compare with August by source. I prefer short answers and charts.",
  );
  await proposal(page).getByRole("radio", { name: "Yes, it's complete" }).check();
  await proposal(page).getByRole("button", { name: "Just this time" }).click();
  const short = said("September 2026 is 60 EGP short of your 300 EGP Contribution target.");
  await expect(main(page).getByRole("heading", { name: short })).toBeVisible();
  await expect(main(page)).toContainText("You are trying this");
  const stored = async () =>
    ((await (await page.request.get("/api/focus")).json()) as { items: unknown[] }).items.length;
  expect(await stored()).toBe(0);
  await main(page).getByRole("button", { name: "Back to how it was" }).click();
  await expect(main(page).getByRole("heading", { name: "At a glance" })).toBeVisible();

  await proposal(page).getByRole("button", { name: "Remember and apply" }).click();
  await expect(main(page).getByRole("heading", { name: short })).toBeVisible();
  expect(await stored()).toBe(5);

  // The change, its records, and back to where they were.
  await tell(page, "Show me the change");
  await expect(main(page).getByRole("heading", { name: "Compare" })).toBeVisible();
  await expect(main(page)).toContainText("−60 EGP");
  await expect(main(page).getByRole("listitem").filter({ hasText: "180 EGP" })).toContainText(
    "−150 EGP",
  );
  await main(page)
    .getByRole("button", { name: /Partner/ })
    .click();
  await expect(main(page).getByRole("heading", { name: "Records", exact: true })).toBeVisible();
  // R5 and R6, under the head.
  await expect(
    main(page).getByRole("region", { name: "Partner, September 2026" }).getByRole("row"),
  ).toHaveCount(3);
  await page.goBack();
  await expect(main(page).getByRole("button", { name: /Partner/ })).toBeFocused();

  // Signed out and in again, in a new conversation.
  await signOut(page);
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByRole("link", { name: "Salma", exact: true }).click();
  await expect(main(page).getByRole("heading", { name: short })).toBeVisible();
  await tell(page, "What needs my attention?");
  await expect(page.getByRole("log")).toContainText(short);

  // Another file in its place. What moved since the file and since the month are two things.
  await bring(page, B, "A new version of results");
  await expect(
    main(page).getByRole("heading", {
      name: said("September 2026 is 15 EGP above your 300 EGP Contribution target."),
    }),
  ).toBeVisible();
  await expect(main(page)).toContainText(
    said("Up 75 EGP (31.3%) since your earlier file, which had 240 EGP."),
  );
  await change(page, "Goal");
  await expect(main(page)).toContainText("105%");
  await expect(main(page)).toContainText("+15 EGP");
  await expect(main(page)).toContainText("(+5%)");

  // Another target, only to see what it would mean.
  await main(page).getByRole("textbox", { name: "Try" }).fill("350");
  await expect(main(page)).toContainText("90% of your target");
  await expect(main(page)).toContainText("35 EGP short.");
  await main(page).getByRole("button", { name: "Cancel" }).click();
  await expect(main(page)).toContainText("105%");
  await page.goto(address);
  await expect(main(page)).toContainText(said("your 300 EGP Contribution target"));

  // Three months are a timeline, and the pinned month stays what it was.
  await bring(page, C, "A new version of results");
  await change(page, "Timeline");
  await expect(main(page).getByRole("radio")).toHaveCount(3);
  await expect(main(page)).toContainText("360 EGP");
  await main(page)
    .getByRole("radio", { name: /September 2026/ })
    .click();
  await expect(main(page)).toContainText("315 EGP");
});

test("the second person: the same file, a limit, a form in place of words, and nothing of the first", async ({
  page,
  browser,
  baseURL,
}) => {
  const other = await (await browser.newContext({ ...(baseURL && { baseURL }) })).newPage();
  await enter(other, "Salma");
  const address = await bring(other, A);

  await enter(page, "Omar");
  // Chosen before the file is there, the form for it is open when it has come.
  await main(page)
    .getByRole("button", { name: /Catch what stands out/ })
    .click();
  await bring(page, A);
  const form = main(page).getByRole("region", { name: "Make this page yours" });
  await expect(form.getByRole("radio", { name: "Records to flag" })).toBeChecked();
  await form.getByLabel("Column").selectOption("Days");
  await form.getByLabel("Limit").fill("4");
  await form.getByLabel("Period").selectOption({ label: "September 2026" });
  await form.getByLabel("And show me").selectOption({ label: "Tables and exact figures" });
  await form.getByRole("button", { name: "See what changes" }).click();
  await expect(proposal(page)).toContainText("Filled in by you.");
  await proposal(page).getByRole("radio", { name: "Yes, it's complete" }).check();
  await proposal(page).getByRole("button", { name: "Remember and apply" }).click();

  await expect(main(page).getByRole("heading", { name: "Exceptions" })).toBeVisible();
  await expect(main(page)).toContainText("2 of 3");
  await expect(main(page)).toContainText("66.7%");
  await expect(main(page)).toContainText("1 without a value");

  // What they call a column is understood from here on.
  await tell(page, "Treat Days as delivery duration");
  await proposal(page).getByRole("button", { name: "Remember and apply" }).click();
  await expect(main(page)).toContainText(said("Delivery duration over 4 days"));
  await tell(page, "What needs my attention?");
  await expect(page.getByRole("log")).toContainText(
    said("2 of 3 known delivery duration values in September 2026 are over 4 days."),
  );

  await main(page).getByRole("textbox", { name: "Your limit" }).fill("6");
  await expect(main(page)).toContainText("1 of 3");
  await main(page).getByRole("button", { name: "Cancel" }).click();
  await expect(main(page)).toContainText("2 of 3");
  await main(page).getByRole("button", { name: "Inspect these exceptions" }).first().click();
  const found = main(page).getByRole("region", { name: /^Delivery duration over 4 days/ });
  // The head, and R4 and R5.
  await expect(found.getByRole("row")).toHaveCount(3);

  // Nobody finds what belongs to the other one.
  await page.goto(address);
  await expect(main(page)).not.toContainText("Results");
  await other.goto("/memory");
  await expect(main(other)).toContainText("Nothing yet.");
  await other.context().close();
});

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("all six views are accessible and fit every screen", async ({ page }) => {
      const check = async (name: string) => {
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(
          violations.map((v) => `${name} ${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`),
        ).toEqual([]);
        for (const width of [1440, 390, 320]) {
          await page.setViewportSize({ width, height: 900 });
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(`${name} ${width} ${overflow}`).toBe(`${name} ${width} 0`);
          // Tiles on one sheet fill every line of it: an empty place looks like something that did not load.
          const gaps = await page.locator("main :is(ul, dl).gap-px.bg-border").evaluateAll((all) =>
            all.flatMap((sheet) => {
              const lines = new Map<number, number>();
              for (const tile of sheet.children) {
                const { top, width: size } = tile.getBoundingClientRect();
                const line = Math.round(top);
                lines.set(line, (lines.get(line) ?? -1) + size + 1);
              }
              return [...lines.values()].filter((filled) => sheet.clientWidth - filled > 2);
            }),
          );
          expect(gaps, `${name} ${width}`).toEqual([]);
        }
        await page.setViewportSize({ width: 1440, height: 900 });
      };
      await page.goto("/data");
      await page.locator('a[href*="sign-up"]').click();
      await page.getByRole("link", { name: "Salma", exact: true }).click();
      await expect(page.locator("#workspace-title")).toBeVisible();
      await check("home");
      // Over the API: how it is filled in is tested above.
      const send = async (path: string, data: object | string, type = "application/json") => {
        const origin = new URL(page.url()).origin;
        const response = await page.request.post(path, {
          ...{ data, headers: { origin, "content-type": type } },
        });
        expect(response.status(), path).toBe(200);
        return (await response.json()) as unknown;
      };
      const read = (await send("/api/datasets/imports", [HEADER, ...C].join("\n"), "text/csv")) as {
        importId: string;
        columns: { index: number; name: string }[];
      };
      const made = (await send(`/api/datasets/imports/${read.importId}/confirm`, {
        ...{ actionId: crypto.randomUUID(), title: "Results", replaces: null, shared: false },
        columns: read.columns.map(({ index, name }) => ({
          ...{ index, name, fieldClass: "internal" },
          reading: name === "Days" ? "quantity" : "auto",
        })),
      })) as { id: string };
      const period = { kind: "fixed", from: "2026-09-01", to: "2026-09-30" };
      const proposed = (await send(`/api/datasets/${made.id}/focus/propose`, {
        contents: [
          {
            ...{ kind: "goal", measure: { op: "sum", field: "Contribution (EGP)" } },
            ...{ target: "300", every: "month", isLimit: false, period },
          },
          {
            ...{ kind: "flag", field: "Days", op: "more_than", value: "4", by: "Source" },
            ...{ every: "month", period },
          },
        ],
      })) as { conversationId: string; proposal: { proposalId: string; items: { id: string }[] } };
      await send(`/api/datasets/${made.id}/focus/confirm`, {
        ...{ conversationId: proposed.conversationId, isComplete: true },
        proposalId: proposed.proposal.proposalId,
        items: proposed.proposal.items.map(({ id }) => id),
      });
      for (const view of ["briefing", "goal", "compare", "exceptions", "timeline", "records"]) {
        await page.goto(`/data/${made.id}?view=${view}`);
        await expect(page.locator("#view-title")).toBeVisible();
        await expect(main(page).locator("h3").first()).toBeVisible();
        const why = main(page).locator('[data-control="why"]').first();
        await why.click();
        await check(view);
      }
      await page.goto("/memory");
      await expect(main(page).getByRole("listitem").first()).toBeVisible();
      await check("memory");
    });
  });
}
