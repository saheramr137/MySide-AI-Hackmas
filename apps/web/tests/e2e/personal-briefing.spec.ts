import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

/*
 * The demonstration: two people, one file, two different pages. The file is the one in `docs/demo`, and the numbers were added up from it without
 * the product. No model takes part in any of it.
 */

const FILE = readFileSync(join(import.meta.dirname, "../../../../docs/demo/demo-orders.csv"));
const MONA =
  "I care about profit more than revenue. My monthly profit target is 150,000 EGP. I prefer short answers and charts.";
const OMAR =
  "I track revenue and units by city. My quarterly revenue target is 2 million. I prefer tables.";

/** As its owner would import it, for the whole team. */
async function bring(page: Page): Promise<string> {
  const read = (await (
    await page.request.post("/api/datasets/imports", {
      headers: { "content-type": "text/csv" },
      data: FILE,
    })
  ).json()) as { importId: string; columns: { index: number; name: string }[] };
  const confirmed = await page.request.post(`/api/datasets/imports/${read.importId}/confirm`, {
    data: {
      ...{ actionId: randomUUID(), title: "Furniture orders", replaces: null, shared: true },
      columns: read.columns.map(({ index, name }) => ({
        ...{ index, name, fieldClass: "internal" },
        reading: name === "Units" ? "quantity" : "auto",
      })),
    },
  });
  return ((await confirmed.json()) as { id: string }).id;
}
async function tell(page: Page, text: string) {
  await page.getByRole("textbox").fill(text);
  await page.keyboard.press("Enter");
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
const REMEMBER = "Remember and apply";
const remember = async (page: Page, text: string, isComplete?: boolean) => {
  await tell(page, text);
  const asked = page.getByRole("group", { name: "Shall I remember this about you?" }).last();
  if (isComplete) await asked.getByRole("radio", { name: "Yes, it's complete" }).check();
  await asked.getByRole("button", { name: REMEMBER }).click();
  await expect(page.getByText("Remembered. Your page has changed.")).toBeVisible();
};

test("what somebody has told for a situation holds only then, and one click leads back", async ({
  page,
}) => {
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  await remember(page, "I care about profit more than revenue. I prefer tables.");
  const usual = main(page).getByRole("heading", { name: "Briefing" });
  await expect(usual).toBeVisible();
  await tell(
    page,
    "When I present to the management board, open the comparison and use charts and short answers.",
  );
  const asked = page.getByRole("group", { name: "Shall I remember this about you?" }).last();
  await expect(asked).toContainText("Only when you say that you are in this situation.");
  await asked.getByRole("button", { name: REMEMBER }).click();
  // Nobody is in it yet.
  await expect(usual).toBeVisible();

  await tell(page, "I'm presenting to the management board in an hour");
  const now = main(page).getByRole("status").filter({ hasText: "Only for now." });
  await expect(now).toContainText("When I present to the management board");
  await expect(main(page).getByRole("heading", { name: "Compare" })).toBeVisible();
  await expect(page).toHaveURL(/[?&]now=/);
  await expect(page.getByRole("log")).toContainText("That is how your page looks now.");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id: rule, nodes }) => [rule, nodes[0]?.html])).toEqual([]);
  // It stays after a reload, and while somebody looks around in it.
  await page.reload();
  await expect(now).toBeVisible();
  await now.getByRole("button", { name: "Back to usual" }).click();
  await expect(usual).toBeVisible();
  await expect(now).toHaveCount(0);

  // From "What I remember" it can be used at any time.
  await page.goto("/memory");
  await main(page).getByRole("link", { name: "Use it now" }).click();
  await expect(now).toBeVisible();
});

test("somebody says what matters to them, and their page becomes theirs", async ({ page }) => {
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  // Everybody sees the same at first.
  await expect(main(page).getByRole("heading", { name: "At a glance" })).toBeVisible();
  await expect(main(page).getByRole("heading", { name: "Make this page yours" })).toBeVisible();

  await tell(page, MONA);
  const asked = page.getByRole("group", { name: "Shall I remember this about you?" });
  await expect(asked.getByRole("checkbox")).toHaveCount(4);
  await expect(asked).toContainText(said("Profit matters more to you than Revenue"));
  await expect(asked).toContainText(said("Your monthly Profit target: 150,000 EGP"));
  // Nothing has changed yet.
  await expect(main(page).getByRole("heading", { name: "At a glance" })).toBeVisible();
  await asked.getByRole("button", { name: REMEMBER }).click();

  // The last record is from the end of December, and that says nothing about whether others are missing.
  const open = said("December 2026 is 11,977 EGP short of your 150,000 EGP Profit target so far.");
  await expect(main(page).getByRole("heading", { name: open })).toBeVisible();
  // The question goes as soon as it is answered.
  await main(page).getByRole("radio", { name: "Yes, it's complete" }).click();
  const headline = said("December 2026 is 11,977 EGP short of your 150,000 EGP Profit target.");
  await expect(main(page).getByRole("heading", { name: headline })).toBeVisible();
  await expect(main(page).getByText("138,023 EGP").filter({ visible: true }).first()).toBeVisible();
  await expect(main(page)).toContainText("Missed");
  await expect(main(page)).toContainText(
    said("Store fell most: Profit down 23,131 EGP (41.8%) against November 2026."),
  );
  await expect(main(page).getByRole("heading", { name: "At a glance" })).toHaveCount(0);

  // What stands out can be looked into, and the answer says how it was calculated.
  const closer = main(page).getByRole("region", { name: "Worth a closer look" });
  await closer.getByRole("button", { name: /What changed in .*Store/ }).click();
  await expect(page.getByRole("region", { name: "Answer" })).toBeVisible();
  await main(page).getByRole("button", { name: "Back to the overview" }).click();

  // A new conversation, after a reload, still knows it.
  await page.reload();
  await expect(main(page).getByRole("heading", { name: headline })).toBeVisible();
  await tell(page, "How am I doing against my target?");
  await expect(page.getByRole("log")).toContainText(
    "138,023 EGP of 150,000 EGP in December 2026, 92%",
  );

  // And so does the first page after coming back.
  await page.goto("/data");
  const welcome = main(page).getByRole("region", { name: headline });
  await expect(welcome).toContainText(/Good (?:morning|afternoon|evening), .*Mona/);
  await expect(welcome).toContainText(headline);
  await expect(welcome).toContainText(/From .Furniture orders., December 2026\./);
  await welcome.getByRole("link", { name: "Look into it" }).click();
  await expect(page).toHaveURL(new RegExp(`/data/${id}\\?view=goal$`));
  await expect(main(page).getByRole("heading", { name: "Goal" })).toBeVisible();
});

test("two people with the same records get two different pages", async ({
  page,
  browser,
  baseURL,
}) => {
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  await remember(page, MONA, true);

  const context = await browser.newContext({ ...(baseURL && { baseURL }) });
  await signIn(context, "baker");
  const other = await context.newPage();
  await other.goto(`/data/${id}`);
  // Nothing of what the first one has said is here.
  await expect(main(other).getByRole("heading", { name: "Make this page yours" })).toBeVisible();
  await remember(other, OMAR, true);
  await expect(
    main(other).getByRole("heading", {
      name: said("Q4 2026 is 198,837 EGP above your 2,000,000 EGP Revenue target."),
    }),
  ).toBeVisible();
  await expect(main(other)).toContainText(said("Revenue and Units by City"));
  await expect(main(other).getByRole("rowheader", { name: "Alexandria" })).toBeVisible();
  await expect(main(other)).not.toContainText("150,000");

  await page.reload();
  await expect(main(page)).toContainText(said("your 150,000 EGP Profit target"));
  await expect(main(page)).not.toContainText("2,000,000");
  await context.close();
});

test("on a phone the changed page comes into sight, and nobody is asked twice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  await page.getByRole("button", { name: "Ask about this data" }).click();
  await tell(page, MONA);
  await page.getByRole("button", { name: REMEMBER }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    main(page).getByRole("heading", { name: said("short of your 150,000 EGP Profit target") }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ask about this data" }).click();
  await expect(
    page.getByRole("dialog").getByText("Remembered. Your page has changed."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: REMEMBER })).toHaveCount(0);
});

test("what is remembered can be seen, changed and forgotten", async ({ page }) => {
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  await remember(page, MONA, true);

  // From the result to its rule, and from there to everything that is remembered.
  await main(page).getByRole("button", { name: "Why this?" }).click();
  await expect(main(page)).toContainText(said("138,023 EGP ÷ 150,000 EGP = 92%"));
  await main(page).getByRole("button", { name: "Change this rule" }).click();
  const form = main(page).getByRole("form", { name: /Change: Your monthly Profit target/ });
  await form.getByRole("textbox", { name: "Target (EGP)" }).fill("many");
  await expect(form.getByRole("button", { name: "Save" })).toBeDisabled();
  await form.getByRole("textbox", { name: "Target (EGP)" }).fill("120,000");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(
    main(page).getByRole("heading", {
      name: said("December 2026 is 18,023 EGP above your 120,000 EGP Profit target."),
    }),
  ).toBeVisible();

  // The page that everybody has is one press away, and so is the way back.
  const change = async (name: RegExp) => {
    await main(page).getByRole("button", { name: "Change view" }).click();
    await main(page)
      .getByRole("region", { name: "Change view" })
      .getByRole("button", { name })
      .click();
  };
  await change(/^Standard overview/);
  await expect(main(page).getByRole("heading", { name: "At a glance" })).toBeVisible();
  await page.goBack();
  await expect(main(page).getByRole("heading", { name: "Briefing" })).toBeVisible();

  await main(page).getByRole("link", { name: "What I remember (5)" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What I remember");
  const watching = page.getByRole("list", { name: "You are watching" });
  await expect(watching.getByRole("listitem")).toHaveCount(1);
  await expect(watching).toContainText(said("Your monthly Profit target: 120,000 EGP"));
  await expect(watching).toContainText("Furniture orders");
  // Stopping to watch keeps the rule and the data.
  await watching.getByRole("button", { name: "Stop watching" }).click();
  await expect(watching).toHaveCount(0);
  const rules = page.getByRole("list", { name: "Rules and preferences" });
  await expect(rules.getByRole("listitem")).toHaveCount(5);
  await rules.getByRole("button", { name: /^Forget: You prefer short answers/ }).click();
  await expect(rules.getByRole("listitem")).toHaveCount(4);

  // In words as well.
  await page.goto(`/data/${id}`);
  await tell(page, "Forget my previous goal.");
  await page.getByRole("button", { name: "Forget", exact: true }).click();
  await expect(page.getByText("Forgotten. Your page has changed.")).toBeVisible();
  await expect(main(page)).not.toContainText("120,000");

  // Everything at once asks first what is meant.
  await page.goto("/memory");
  await page.getByRole("button", { name: "Forget everything" }).click();
  const clear = page.getByRole("form", { name: "What should be forgotten?" });
  await expect(clear.getByRole("button", { name: "Forget it" })).toBeDisabled();
  await clear.getByRole("radio", { name: /^Everything that I remember about you/ }).check();
  await clear.getByRole("button", { name: "Forget it" }).click();
  await expect(
    page.getByText("Forgotten. Your data and kept views are still there."),
  ).toBeVisible();
  await page.goto(`/data/${id}`);
  await expect(main(page).getByRole("heading", { name: "Make this page yours" })).toBeVisible();
});

test("a view can be tried, kept as the first one, and given back, and nothing else changes with it", async ({
  page,
}) => {
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  await remember(page, MONA, true);
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/datasets/query")) calls.push(request.url());
  });
  const open = async () => {
    await main(page).getByRole("button", { name: "Change view" }).click();
    return main(page).getByRole("region", { name: "Change view" });
  };
  await (await open()).getByRole("button", { name: /^Timeline/ }).click();
  await expect(main(page).getByRole("heading", { name: "Timeline" })).toBeVisible();
  // Twelve months, each of which can be reached with the arrow keys.
  const points = main(page).getByRole("radiogroup", { name: "Choose a period" }).getByRole("radio");
  await expect(points.last()).toBeChecked();
  await points.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(points.last()).not.toBeChecked();
  await expect(points.nth((await points.count()) - 2)).toBeFocused();

  // Tried once, it is gone with the next visit.
  await page.goto(`/data/${id}`);
  await expect(main(page).getByRole("heading", { name: "Briefing" })).toBeVisible();
  await (await open()).getByRole("button", { name: /^Compare/ }).click();
  await expect(main(page).getByRole("heading", { name: "Compare" })).toBeVisible();
  await (await open()).getByRole("button", { name: "Always start with this view" }).click();
  await page.goto(`/data/${id}`);
  await expect(main(page).getByRole("heading", { name: "Compare" })).toBeVisible();
  await expect(main(page)).toContainText("Your default view");

  // The rules stay, and no question was asked for any of it.
  await (await open()).getByRole("button", { name: "Restore original view" }).click();
  await expect(main(page).getByRole("heading", { name: "Briefing" })).toBeVisible();
  await expect(main(page)).toContainText(said("your 150,000 EGP Profit target"));
  expect(calls).toEqual([]);
});

test("a calculation that fails says so, keeps what was there, and can be tried again", async ({
  page,
}) => {
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  await remember(page, MONA, true);
  await page.goto(`/data/${id}?view=goal`);
  let isDown = true;
  await page.route("**/focus/explore", (route) =>
    isDown ? route.fulfill({ status: 500, body: "{}" }) : route.continue(),
  );
  await main(page).getByRole("textbox", { name: "Try" }).fill("200,000");
  await expect(main(page)).toContainText("That view could not be loaded. Nothing was changed.");
  await expect(main(page)).toContainText("92%");
  isDown = false;
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(main(page)).toContainText("69% of your target");

  // It becomes theirs only with a second yes.
  await main(page).getByRole("button", { name: "Keep as my target" }).click();
  await expect(main(page)).toContainText(/Change your saved number to .200,000 EGP.\?/);
  await main(page).getByRole("button", { name: "Yes, change it" }).click();
  await expect(main(page)).toContainText(said("of 200,000 EGP"));
  await page.reload();
  await expect(main(page)).toContainText(said("of 200,000 EGP"));
});

test("another target is the one that somebody pulls to, however slowly", async ({ page }) => {
  const id = await bring(page);
  await page.goto(`/data/${id}`);
  await remember(page, MONA, true);
  await page.goto(`/data/${id}?view=goal`);
  const scale = main(page).getByRole("slider");
  const amount = main(page).getByRole("textbox", { name: "Try" });
  await expect(amount).toHaveValue("150000");
  await scale.scrollIntoViewIfNeeded();
  const { x = 0, y = 0, width = 0, height = 0 } = (await scale.boundingBox()) ?? {};
  const end = await scale.getAttribute("max");
  /** Takes the handle, which stands in the middle of the scale, to seven tenths of it. */
  const pull = async (steps: number, pauseMs: number) => {
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    for (let step = 1; step <= steps; step++) {
      await page.mouse.move(x + width * (0.5 + (0.2 * step) / steps), y + height / 2);
      // Longer than it takes until the page is calculated for what is tried.
      await page.waitForTimeout(pauseMs);
      await expect(scale).toHaveAttribute("max", end ?? "");
    }
    await page.mouse.up();
    return amount.inputValue();
  };
  const atOnce = await pull(1, 0);
  expect(Number(atOnce)).toBeGreaterThan(200_000);
  await main(page).getByRole("button", { name: "Cancel" }).click();
  await expect(amount).toHaveValue("150000");
  expect(await pull(6, 400)).toBe(atOnce);
});

test("no word of a table is cut in two beside the open conversation", async ({ page }) => {
  const id = await bring(page);
  for (const width of [1280, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/data/${id}?view=records`);
    if (width < 1024) await main(page).getByRole("button", { name: "Table" }).click();
    const records = main(page).getByRole("region", { name: /^Records of/ });
    await expect(records.getByRole("table")).toBeVisible();
    const cut = await records.locator("bdi").evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const text = cell.firstChild;
        if (!(text instanceof Text)) return [];
        return [...text.data.matchAll(/[\p{L}\p{N}]+/gu)]
          .filter(({ 0: word, index }) => {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + word.length);
            const lines = [...range.getClientRects()].map(({ top }) => Math.round(top));
            return new Set(lines).size > 1;
          })
          .map(([word]) => word);
      }),
    );
    expect([width, [...new Set(cut)]]).toEqual([width, []]);
    // Only the table scrolls sideways, and never the page.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  }
});

test.describe("with a model", () => {
  test.use({ hasModel: true });

  test("a card says what was left out of a long text, and keeps only what it shows", async ({
    page,
    providers,
  }) => {
    const id = await bring(page);
    await page.goto(`/data/${id}`);
    const understood = {
      ...{ said: "what is left at the end counts for me", is: "matters" },
      field: "Profit (EGP)",
    };
    // It is asked once for the rest, and has nothing to add.
    providers.will("remember", { parts: [understood] });
    providers.will("remember", { parts: [understood] });
    await tell(
      page,
      "Honestly, what is left at the end counts for me. Nothing says it like a picture.",
    );
    const asked = page.getByRole("group", { name: "Shall I remember this about you?" });
    await expect(asked.getByRole("checkbox")).toHaveCount(1);
    await expect(asked).toContainText("Not included");
    await expect(asked).toContainText("Nothing says it like a picture");
    expect(providers.requests).toHaveLength(2);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);

    await asked.getByRole("button", { name: REMEMBER }).click();
    await expect(page.getByText("Remembered. Your page has changed.")).toBeVisible();
    await expect(asked).toContainText("Nothing says it like a picture");
  });

  test("an answer can be the first thing from now on", async ({ page, providers }) => {
    const id = await bring(page);
    await page.goto(`/data/${id}`);
    providers.will("plan_query", {
      kind: "summary",
      groupBy: [{ field: "City", said: "city", names: ["city"], orElse: [] }],
      measures: [{ as: "units", op: "sum", field: "Units", asked: "whole" }],
      sort: [{ by: "units", direction: "desc" }],
    });
    await tell(page, "Units by city, highest first");
    await expect(page.getByRole("region", { name: "Answer" })).toBeVisible();
    await remember(page, "Make this my default view.");
    await expect(main(page)).toContainText("Your default view");
    await expect(main(page)).toContainText(said("Total Units by City"));
    // One request for the question, and none for the rest.
    expect(providers.requests).toHaveLength(1);
  });
});

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["en-US", "dark"],
  ["ar-EG", "light"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("the briefing is accessible and fits every screen", async ({ page }, info) => {
      const check = async (name: string) => {
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(
          violations.map((v) => `${name} ${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`),
        ).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(`${name} ${overflow}`).toBe(`${name} 0`);
        if (process.env.SHOTS) {
          await page.screenshot({
            path: `${process.env.SHOTS}/briefing-${info.project.name}-${locale}-${colorScheme}-${name}.png`,
            fullPage: true,
          });
        }
      };
      const id = await bring(page);
      await page.goto(`/data/${id}`);
      await expect(main(page).getByRole("region").first()).toBeVisible();
      await check("invitation");
      await tell(page, MONA);
      const asked = page.getByRole("group").filter({ has: page.getByRole("checkbox") });
      await expect(asked).toBeVisible();
      await check("proposal");
      await asked.getByRole("button", { name: /Remember and apply|تذكّر وطبّق/ }).click();
      await expect(
        main(page)
          .getByText(/138,023|١٣٨٬٠٢٣/)
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      for (const width of [1440, 1024, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await check(String(width));
      }
      await page.goto("/data");
      await expect(page.getByRole("link", { name: /Furniture orders/ }).first()).toBeVisible();
      await check("home");
    });
  });
}
