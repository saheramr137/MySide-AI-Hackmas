import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

const HEADER = "order_id,customer,quantity,pickup_time";
const TODAY = `${HEADER},price\n1042,Mona,6,18:00,90\n1043,عمر,2,17:05,30\n`;

const open = async (page: Page, path = "/orders") => {
  // The stand-in for WorkOS sends the browser straight back.
  await page.goto("/api/session/sign-in");
  await page.goto(path);
};
const expectWellMade = async (page: Page, state: string) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`),
    state,
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, state).toBe(0);
};

test.describe("an owner with a real account", () => {
  test.use({ as: null, hasBox: true });

  test("brings orders in from Box, sees them, and sends a report back", async ({ page, box }) => {
    box.put("today.csv", TODAY);
    await open(page);
    await page.getByRole("link", { name: "Import orders" }).click();
    await page.getByRole("button", { name: /today\.csv/ }).click();
    await expect(page.getByRole("paragraph").filter({ hasText: "2 orders to add" })).toBeVisible();
    await expect(page.getByText("8 cookies in all.", { exact: false })).toBeVisible();
    await expect(page.getByText("Not imported: \u2068price\u2069.")).toBeVisible();
    await expect(page.getByRole("row", { name: /عمر/ })).toContainText("1043");
    // Nothing has been stored yet.
    const orders = async () =>
      ((await (await page.request.get("/api/orders")).json()) as { orders: object[] }).orders;
    expect(await orders()).toHaveLength(2);

    await page.getByRole("button", { name: "Add 2 orders" }).click();
    await expect(page.getByText("2 orders added")).toBeVisible();
    expect(await orders()).toHaveLength(4);
    await page.getByRole("link", { name: "See the orders" }).click();
    await expect(page.getByRole("table", { name: "Orders" }).getByText("Mona")).toBeVisible();

    await page.getByRole("link", { name: "Order report" }).click();
    await expect(page.getByRole("row", { name: /^Total/ })).toContainText("22");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download as CSV" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("myside-orders-v2.csv");
    expect(await readFile(await download.path(), "utf8")).toContain("1042,Mona,6,0,6,18:00");
    await page.getByRole("button", { name: "Send to Box" }).click();
    await expect(page.getByText("The report is in Box")).toBeVisible();
    expect([...box.files.values()].map(({ name }) => name)).toEqual([
      "today.csv",
      expect.stringMatching(/^myside-orders-v2-.*\.csv$/),
    ]);

    // Imported orders are now protected from the reset.
    await page.goto("/settings");
    await expect(page.getByText("Imported orders are protected")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset the example records" })).toHaveCount(0);
  });

  test("is told about conflicts and mistakes, corrects the file, and goes on", async ({
    page,
    box,
  }) => {
    box.put("today.csv", TODAY);
    await open(page, "/orders/import");
    const file = page.getByRole("button", { name: /today\.csv/ });
    await file.click();
    await page.getByRole("button", { name: "Add 2 orders" }).click();
    await page.getByRole("button", { name: "Choose another file" }).click();

    box.put("today.csv", `${HEADER}\n1042,Mona,9,18:00\n`);
    await file.click();
    await expect(page.getByText("This file disagrees with orders")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "1042" })).toContainText(
      /Cookies: In MySide6In this line9/,
    );
    await expect(page.getByRole("button", { name: /^Add/ })).toHaveCount(0);

    box.put("today.csv", `${HEADER}\n1042,Mona,six,18:00\n1044,Lina,1,5 PM\n`);
    await page.getByRole("button", { name: "Check the file again" }).click();
    await expect(page.getByText("This file can't be imported")).toBeVisible();
    await expect(page.getByText("This must be a whole number", { exact: false })).toBeVisible();
    await expect(page.getByText("Line 3")).toBeVisible();

    box.put("today.csv", `${HEADER}\n1042,Mona,6,18:00\n1044,Lina,1,17:00\n`);
    await page.getByRole("button", { name: "Check the file again" }).click();
    await expect(page.getByText("1 order already here.", { exact: false })).toBeVisible();

    // The file changes while the person is looking at it.
    box.put("today.csv", `${HEADER}\n1044,Lina,2,17:00\n`);
    await page.getByRole("button", { name: "Add 1 order" }).click();
    await expect(page.getByText("Something changed after you looked.")).toBeVisible();
    await expect(page.getByRole("row", { name: /Lina/ })).toContainText("2");
    await page.getByRole("button", { name: "Add 1 order" }).click();
    await expect(page.getByText("1 order added")).toBeVisible();

    await page.getByRole("button", { name: "Choose another file" }).click();
    await file.click();
    await expect(page.getByText("Everything in this file is here already")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Add/ })).toHaveCount(0);
  });

  test("learns what is wrong with Box, and whether trying again can help", async ({
    page,
    box,
  }) => {
    box.state.failure = { status: 403 };
    await open(page, "/orders/import");
    await expect(page.getByText("MySide has no access to the folder in Box")).toBeVisible();
    box.state.failure = { status: 429, retryAfter: "12" };
    await page.getByRole("button", { name: "Look again" }).click();
    await expect(page.getByText("Try again in 12 seconds.", { exact: false })).toBeVisible();
    box.state.failure = { status: 500 };
    await page.getByRole("button", { name: "Look again" }).click();
    await expect(page.getByText("Box can't be reached right now")).toBeVisible();
    box.state.failure = null;
    await page.getByRole("button", { name: "Look again" }).click();
    await expect(page.getByText("There are no CSV files in the folder yet")).toBeVisible();

    box.put("today.csv", TODAY);
    await page.getByRole("button", { name: "Look again" }).click();
    // The click returns before the list has been asked for, and only the next request is meant to fail.
    const file = page.getByRole("button", { name: /today\.csv/ });
    await expect(file).toBeVisible();
    box.state.failure = { status: 500 };
    await file.click();
    await expect(page.getByText("Box can't be reached right now")).toBeVisible();
    box.state.failure = null;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("paragraph").filter({ hasText: "2 orders to add" })).toBeVisible();

    // The answer to the confirmation is lost. Trying again adds nothing twice.
    box.state.failure = { status: 500 };
    await page.getByRole("button", { name: "Add 2 orders" }).click();
    await expect(page.getByText("nothing is added twice", { exact: false })).toBeVisible();
    box.state.failure = null;
    await page.getByRole("button", { name: "Add 2 orders" }).click();
    await expect(page.getByText("2 orders added")).toBeVisible();
  });

  test("can import as many orders as are allowed, and every page stays usable", async ({
    page,
    box,
  }) => {
    const rows = Array.from(
      { length: 200 },
      (_, index) =>
        `${index},Customer ${index},${1 + (index % 9)},${17 + (index % 6)}:${10 + (index % 50)}`,
    );
    box.put("many.csv", `${HEADER}\n${rows.join("\n")}`);
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page, "/orders/import");
    await page.getByRole("button", { name: /many\.csv/ }).click();
    // The decision stays in sight, although the list fills many screens.
    await expect(page.getByRole("button", { name: "Add 200 orders" })).toBeInViewport();
    await page.getByRole("button", { name: "Add 200 orders" }).click();
    await page.getByRole("link", { name: "See the orders" }).click();
    await expect(page.getByText("Customer 199")).toBeVisible();
    // Named one by one, the pickups alone would fill several screens.
    const also = page.getByText(/^Also due:/).filter({ visible: true });
    await expect(also).toContainText(/and \d+ more\./);
    await expectWellMade(page, "orders");
  });

  for (const [locale, colorScheme, width] of [
    ["en-US", "light", 320],
    ["en-US", "dark", 1280],
    ["ar-EG", "light", 1280],
    ["ar-EG", "dark", 320],
  ] as const) {
    test.describe(`${locale} ${colorScheme} ${width}`, () => {
      test.use({
        ...{ locale, colorScheme, viewport: { width, height: 800 } },
        contextOptions: { reducedMotion: "reduce" },
      });

      test("every state is accessible and fits", async ({ page, box }) => {
        const file = page.getByRole("button", { name: /today\.csv/ });
        const main = page.getByRole("main");
        const next = async () => {
          await page.reload();
          await file.click();
        };
        await open(page, "/orders/import");
        await expect(main.getByText(/order_id/)).toBeVisible();
        await expectWellMade(page, "no files");
        box.put("today.csv", TODAY);
        await page.reload();
        await expect(file).toBeVisible();
        await expectWellMade(page, "files");
        await file.click();
        await expect(page.getByRole("table")).toBeVisible();
        await expectWellMade(page, "ready");
        await page.getByRole("table").locator("xpath=following::button[1]").click();
        await expect(main.locator('a[href="/orders"]')).toHaveCount(2);
        await expectWellMade(page, "added");

        box.put(
          "today.csv",
          `${HEADER}\n1042,${"Montgomery-Featherstone ".repeat(3).trim()},9,18:30\n`,
        );
        await next();
        await expect(main.getByText(/Featherstone/)).toBeVisible();
        await expectWellMade(page, "conflict");
        box.put("today.csv", "order_id,customer\n1,A");
        await next();
        await expect(main.getByText("pickup_time")).toBeVisible();
        await expectWellMade(page, "invalid");
        box.state.failure = { status: 403 };
        await page.reload();
        await expect(page.getByRole("alert")).toBeVisible();
        await expectWellMade(page, "no access");
        await page.goto("/orders/report");
        await expect(page.getByRole("table")).toBeVisible();
        await expectWellMade(page, "report");
      });
    });
  }
});

test("a demo owner is not led there, and is told why it is closed", async ({ page }) => {
  await page.goto("/orders");
  await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import orders" })).toHaveCount(0);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  for (const path of ["/orders/import", "/orders/report"]) {
    await page.goto(path);
    await expect(page.getByText("Only an owner can do this")).toBeVisible();
  }
  expect(asked.filter((url) => /imports|reports/.test(url) && url.includes("/api/"))).toEqual([]);
});
