import AxeBuilder from "@axe-core/playwright";
import { expect, signIn, test } from "./app";

test.use({ as: null, visitorDemos: true });

test("a theme that a visitor has chosen stays after a refresh and on every page", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).first().click();
  await expect(page).toHaveURL(/\/data$/);
  const html = page.locator("html");
  // The page before it has two such buttons, and can still be there for a moment.
  await expect(page.getByRole("link", { name: "Personal expenses" })).toBeVisible();
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await page.reload();
  await expect(page.getByRole("link", { name: "Personal expenses" })).toBeVisible();
  await expect(html).toHaveClass(/dark/);
  await page.goto("/data/example-expenses");
  await expect(html).toHaveClass(/dark/);
  await page.goto("/");
  await expect(html).toHaveClass(/dark/);
});

test("one click opens a workspace, where one visitor is the owner and the team operator", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.getByRole("button", { name: "Try the live demo" }).first().click();
  await expect(page).toHaveURL(/\/data$/);
  // Examples can be explored, and nobody uploads a file to a public demonstration.
  await expect(page.getByRole("link", { name: "Personal expenses" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import a CSV file" })).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "Orders" }).click();
  const bar = page.getByRole("region", { name: "About this demo" });
  await expect(bar).toContainText("made up and only yours");
  await expect(bar.getByRole("button", { name: "Owner" })).toHaveAttribute("aria-pressed", "true");

  // The other person's screen, beside this one.
  const opening = context.waitForEvent("page");
  await bar.getByRole("link", { name: "Open the team operator's screen in a new tab" }).click();
  const operator = await opening;
  await expect(operator).toHaveURL(/\/orders$/);
  await expect(
    operator
      .getByRole("group", { name: "See the workspace as" })
      .getByRole("button", { name: "Team operator" }),
  ).toHaveAttribute("aria-pressed", "true");
  await operator.getByRole("textbox").fill("Show batches of 6");
  await operator.getByRole("textbox").press("Enter");
  await operator.getByRole("button", { name: "Keep this view" }).click();
  await operator.getByRole("button", { name: "Mark as completed" }).first().click();
  await operator.getByRole("button", { name: "Record as completed" }).click();

  // The owner sees the change of the records, and not the operator's view of them.
  await expect(page.getByRole("row").filter({ hasText: "Sarah" })).toContainText("4 of 4", {
    timeout: 10_000,
  });
  await expect(page.getByRole("heading", { name: "Batch 1" })).toHaveCount(0);

  await bar.getByRole("button", { name: "Team operator" }).click();
  await expect(page.getByRole("heading", { name: "Batch 1" })).toBeVisible();
  await page.reload();
  await expect(bar.getByRole("button", { name: "Team operator" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a tab with a real account stays what it is, and ending the demo ends every tab of it", async ({
  page,
  context,
}) => {
  await signIn(context, "owner");
  const real = await context.newPage();
  await real.goto("/orders");
  await expect(real.getByRole("table", { name: "Orders" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).first().click();
  await expect(page.getByRole("region", { name: "About this demo" })).toBeVisible();
  await real.reload();
  await expect(real.getByRole("table", { name: "Orders" })).toBeVisible();
  await expect(real.getByRole("region", { name: "About this demo" })).toHaveCount(0);

  const second = await context.newPage();
  await second.goto("/orders?demo=baker");
  await expect(second.getByRole("region", { name: "About this demo" })).toBeVisible();
  await page.getByRole("button", { name: "End demo" }).click();
  await expect(page.getByRole("button", { name: "Try the live demo" })).toBeVisible();
  await expect(page.getByText("The demo has ended.")).toHaveCount(0);
  await expect(second.getByText("The demo has ended.")).toBeVisible({ timeout: 10_000 });
  await expect(real.getByRole("table", { name: "Orders" })).toBeVisible();
});

test("a switch that fails leaves the tab as the person it still shows", async ({ page }) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "Try the live demo" }).click();
  const bar = page.getByRole("region", { name: "About this demo" });
  const isOwner = () =>
    expect(bar.getByRole("button", { name: "Owner" })).toHaveAttribute("aria-pressed", "true");
  await isOwner();

  await page.route("**/api/me", (route) => route.abort());
  const failed = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/me"));
  await bar.getByRole("button", { name: "Team operator" }).click();
  expect((await failed).headers()["x-myside-demo"]).toBe("baker");
  await expect(bar.getByRole("button", { name: "Team operator" })).toBeEnabled();
  await isOwner();
  const next = await page.waitForRequest("**/api/orders");
  expect(next.headers()["x-myside-demo"]).toBe("owner");

  await page.unroute("**/api/me");
  await page.reload();
  await isOwner();
});

test("when no more can be opened, the visitor is told", async ({ page }) => {
  await page.route("**/api/demo/start", (route) =>
    route.fulfill({
      status: 429,
      json: { error: { code: "RATE_LIMITED", message: "Busy" } },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).first().click();
  await page.getByRole("button", { name: "Try the live demo" }).click();
  await expect(page.getByRole("alert")).toContainText("Many people are trying MySide right now.");
});

for (const [locale, colorScheme, width] of [
  ["en-US", "light", 320],
  ["ar-EG", "dark", 320],
  ["ar-EG", "light", 1280],
] as const) {
  test(`the demo is accessible and fits: ${locale} ${colorScheme} ${width}`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      ...{ baseURL, locale, colorScheme, reducedMotion: "reduce" },
      viewport: { width, height: 800 },
    });
    const page = await context.newPage();
    const start = page.getByRole("button", { name: locale === "ar-EG" ? /جرّب MySide/ : /Try the/ });
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id }) => id)).toEqual([]);
      const overflow = () => document.documentElement.scrollWidth - window.innerWidth;
      expect(await page.evaluate(overflow)).toBeLessThanOrEqual(0);
    };
    await page.goto("/orders");
    await expect(start).toBeVisible();
    await check();
    await start.click();
    await expect(page.getByRole("table")).toBeVisible();
    await check();
    await context.close();
  });
}

test("a visitor makes an example theirs, looks at the evidence, and leaves nothing behind", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).first().click();
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "Tell me what you want to follow" }),
  ).toBeVisible();
  await main.getByRole("button", { name: "Tell MySide" }).click();
  const box = page.getByRole("complementary").getByRole("textbox");
  await expect(box).toBeFocused();
  // Several examples have amounts, so MySide asks which one is meant, and adds up nothing before.
  await box.fill("My monthly amount limit is 9,000 EGP");
  await page.keyboard.press("Enter");
  await page
    .getByRole("log")
    .getByRole("button", { name: /^Personal expenses/ })
    .click();
  await expect(page).toHaveURL(/example-expenses$/);
  const asked = page.getByRole("group", { name: "Shall I remember this about you?" });
  await expect(asked).toContainText("Your monthly");
  await asked.getByRole("button", { name: "Remember and apply" }).click();
  await expect(main.getByRole("heading", { name: "Briefing" })).toBeVisible();
  await main.getByRole("button", { name: "Why this?" }).click();
  await expect(main).toContainText("Nobody has confirmed that it is complete");

  // Everything can be begun anew, and the example stays what it is.
  await page.goto("/memory");
  await page.getByRole("button", { name: "Forget everything" }).click();
  const clear = page.getByRole("form", { name: "What should be forgotten?" });
  await clear.getByRole("radio", { name: /^Everything that I remember/ }).check();
  await clear.getByRole("button", { name: "Forget it" }).click();
  await page.goto("/data/example-expenses");
  await expect(main.getByRole("heading", { name: "At a glance" })).toBeVisible();
});
