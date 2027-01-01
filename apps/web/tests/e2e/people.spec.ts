import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

const batches = (page: Page) => page.getByRole("list", { name: "Batches" }).getByRole("heading");
const row = (page: Page, name: string) =>
  page.getByRole("table", { name: "Orders" }).getByRole("row").filter({ hasText: name });

const ask = async (page: Page, request: string) => {
  await page.getByRole("textbox").fill(request);
  await page.keyboard.press("Enter");
};

test.describe("without a session", () => {
  test.use({ as: null });

  test("the app asks who is there, and nothing of one person is left for the next", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Open workspace" }).first().click();
    await expect(page.getByRole("table")).toHaveCount(0);
    await page.getByRole("button", { name: /^Team operator/ }).click();
    await page.getByRole("link", { name: "Orders", exact: true }).click();
    // The first page has an agent of its own, with a box of its own.
    await expect(page.getByRole("heading", { level: 1, name: "Orders" })).toBeVisible();
    await ask(page, "batches of 6");
    await page.getByRole("button", { name: "Keep this view" }).click();
    await expect(batches(page)).toHaveCount(3);
    await page.reload();
    await expect(batches(page)).toHaveCount(3);

    await page.getByRole("button", { name: "Sign out Omar" }).click();
    await expect(page.getByRole("heading", { name: "Choose an account" })).toBeVisible();
    await page.getByRole("button", { name: /^Owner/ }).click();
    await expect(row(page, "Sarah")).toBeVisible();
    await expect(page.getByText("You kept a view")).toHaveCount(0);
  });

  test("every way in shows the same scene, and leads to the page that was asked for", async ({
    page,
    context,
  }) => {
    const scene = page.getByRole("complementary", { name: "Same data. Different worlds." });
    for (const [path, heading] of [
      ["/data", "Your workspace"],
      ["/data/example-campaigns", "Marketing campaigns"],
      ["/data/import", "Import a CSV file"],
      ["/orders", "Orders"],
      ["/tasks", "Tasks"],
      ["/settings", "Settings"],
    ] as const) {
      await context.clearCookies();
      await page.goto(path);
      // The scene is about the account being considered.
      await expect(scene).toContainText("What the owner promises customers");
      await page.getByRole("button", { name: /^Team operator/ }).focus();
      await expect(scene).toContainText("What the team operator completes next");
      await expect(scene.locator(".piece")).toHaveCount(14);
      // Its photograph is there, and not only the place for it.
      const photograph = scene.locator("img");
      await expect(photograph).toBeVisible();
      await expect
        .poll(() => photograph.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
      await page.getByRole("button", { name: /^Owner/ }).press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(scene).toHaveCount(0);
    }
  });
});

test("when a session ends, the app returns to sign-in", async ({ page, context }) => {
  await page.goto("/orders");
  await expect(row(page, "Sarah")).toBeVisible();
  await context.clearCookies();
  await expect(page.getByRole("heading", { name: "Choose an account" })).toBeVisible({
    timeout: 10_000,
  });
});

test.describe("the team operator", () => {
  test.use({ as: "baker" });

  test("a batch the operator records appears for the owner, whose own view stays the same", async ({
    page,
    browser,
    baseURL,
  }) => {
    const ownerContext = await browser.newContext({ baseURL });
    await signIn(ownerContext, "owner");
    const owner = await ownerContext.newPage();
    await owner.goto("/orders");
    await expect(row(owner, "Sarah")).toContainText("0 of 4");

    await page.goto("/orders");
    await ask(page, "batches of 6");
    // A preview is not a place to change orders from.
    await expect(page.getByRole("button", { name: "Mark as completed" })).toHaveCount(0);
    await page.getByRole("button", { name: "Keep this view" }).click();
    await page.getByRole("button", { name: "Mark as completed" }).first().click();
    await page.getByRole("button", { name: "Not yet" }).click();
    await expect(page.getByRole("button", { name: "Mark as completed" }).first()).toBeFocused();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Record as completed" }).click();
    await expect(batches(page)).toHaveCount(2);
    await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeFocused();
    const justCompleted = "Just completed: 4 units for Sarah and 2 units for John.";
    await expect(page.getByText(justCompleted)).toBeVisible();
    // John's units keep their color, although Sarah's are no longer there.
    await expect(
      page.getByRole("list", { name: "Batches" }).locator(".bg-unit-2").first(),
    ).toBeVisible();
    await expect(page.locator(".bg-unit-1")).toHaveCount(0);

    // Sarah's order is finished, and John's has two of its ten.
    await expect(row(owner, "John")).toContainText("2 of 10", { timeout: 10_000 });
    await expect(owner.getByText(justCompleted)).toBeVisible();
    await expect(owner.getByRole("button", { name: "Mark as completed" })).toHaveCount(0);
    await ownerContext.close();
  });

  test("a retry after a lost answer records the batch once", async ({ page }) => {
    await page.goto("/orders");
    await ask(page, "batches of 6");
    await page.getByRole("button", { name: "Keep this view" }).click();
    // Freezes the screen's own updates, so that the retry is sent for the same batch.
    await page.route("**/api/orders", (route) => route.abort());
    await page.route("**/api/view?*", (route) => route.abort());
    await page.route(
      "**/api/trays/complete",
      async (route) => {
        await route.fetch();
        await route.abort();
      },
      { times: 1 },
    );
    await page.getByRole("button", { name: "Mark as completed" }).first().click();
    await page.getByRole("button", { name: "Record as completed" }).click();
    await expect(page.getByText("Trying again won't count it twice.")).toBeVisible();
    await page.unroute("**/api/orders");
    await page.unroute("**/api/view?*");
    await page.getByRole("button", { name: "Record as completed" }).click();
    await expect(batches(page)).toHaveCount(2);
  });

  test("a preview is not kept once the orders have changed, and can be made again", async ({
    page,
  }) => {
    await page.goto("/orders");
    await ask(page, "batches of 5");
    await expect(page.getByRole("button", { name: "Keep this view" })).toBeVisible();
    await page.request.post("/api/trays/complete", {
      data: {
        actionId: crypto.randomUUID(),
        expectedRecordsVersion: 1,
        capacity: 6,
        trayNumber: 1,
      },
    });
    await expect(page.getByText("Something changed since this preview.")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: "Preview again" }).click();
    await page.getByRole("button", { name: "Keep this view" }).click();
    await expect(batches(page)).toHaveCount(2);
  });
});

test("on a 320 px phone, settings hold what the bar has no room for", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  // As a server without preference storage answers, whether or not this one has it.
  await page.route("**/api/preferences", (route) =>
    route.fulfill({
      status: 404,
      json: { error: { code: "NOT_FOUND", message: "This API route does not exist" } },
    }),
  );
  await page.goto("/orders");
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  // It says so, instead of losing a value.
  await expect(page.getByText("Your batch capacity can't be saved yet.")).toBeVisible();
  await expect(page.getByRole("spinbutton")).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("radio", { name: "العربية" }).check();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await expect(page.getByRole("heading", { name: "اختر حسابًا" })).toBeVisible();
});

test("losing the server keeps the records on screen, says so, and recovers", async ({ page }) => {
  await page.goto("/orders");
  await expect(row(page, "Sarah")).toBeVisible();
  await page.route("**/api/**", (route) => route.abort());
  await expect(page.getByText(/can't reach the server/)).toBeVisible({ timeout: 15_000 });
  await expect(row(page, "Sarah")).toBeVisible();
  await page.unroute("**/api/**");
  await expect(page.getByText(/can't reach the server/)).toHaveCount(0, { timeout: 10_000 });
});

for (const locale of ["en-US", "ar-EG"]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("the agent understands every example it offers", async ({ page }) => {
      for (const path of ["/orders", "/tasks"]) {
        await page.goto(path);
        const items = page.getByRole("complementary").getByRole("listitem");
        await expect(items.first()).toBeVisible();
        const examples = await items.allTextContents();
        for (const request of examples) {
          const response = await page.request.post("/api/agent/preview", {
            data: {
              workspace: path.slice(1),
              request,
              locale: locale.slice(0, 2),
            },
          });
          const { status } = (await response.json()) as { status: string };
          expect(["success", "warning", "question"], request).toContain(status);
        }
      }
    });
  });
}
