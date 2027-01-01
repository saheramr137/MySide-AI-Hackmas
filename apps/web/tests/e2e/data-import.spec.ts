import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./app";

const FILE = [
  "Client,العميل,Fee,Joined,Note",
  '"Cedar, Ltd",شركة الأرز,1250.10,03/04/2026,"=HYPERLINK(""http://x.example"")"',
  'Palm Co,النخيل,,05/06/2026,"<img src=x onerror=alert(1)>"',
].join("\r\n");

const choose = (page: Page, content: string | Buffer, name = "clients.csv") =>
  page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: "application/vnd.ms-excel",
    buffer: Buffer.from(content),
  });

const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
};

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a file is checked, imported, and private until its owner says otherwise", async ({
  page,
  context,
}) => {
  await page.goto("/data");
  await page.getByRole("link", { name: "Import a CSV file" }).click();
  await choose(page, FILE);
  await expect(page.getByRole("heading", { name: "Check your data" })).toBeVisible();
  await expect(page.getByText("Rows: 2. Columns: 5.")).toBeVisible();
  // Untrusted cells are only text.
  await expect(page.getByText("<img src=x onerror=alert(1)>")).toBeVisible();
  await expect(page.getByText("Cells with a formula: 1")).toBeVisible();
  for (const list of await page.getByRole("combobox", { name: "Privacy" }).all()) {
    await expect(list).toHaveValue("personal");
  }
  // Nothing exists before it is confirmed.
  const titles = async () => {
    const response = await page.request.get("/api/datasets");
    const { datasets } = (await response.json()) as { datasets: { title: string }[] };
    return datasets.map(({ title }) => title);
  };
  expect(await titles()).not.toContain("clients");

  await page.getByRole("checkbox", { name: /Keep the column .*Note/ }).uncheck();
  await page.getByRole("combobox", { name: "Read as" }).nth(3).selectOption("day_first");
  await page.getByRole("combobox", { name: "Privacy" }).first().selectOption("internal");
  await page.getByRole("checkbox", { name: /Share this data/ }).check();
  await page.getByRole("button", { name: "Import this data" }).click();

  await expect(page.getByRole("combobox", { name: "Dataset" })).toHaveValue(/^[0-9a-f-]{36}$/);
  await expect(page.getByText("Version 1")).toBeVisible();
  const fields = page.getByRole("table");
  await expect(fields.getByRole("rowheader")).toHaveCount(4);
  await expect(fields).not.toContainText("Note");
  const address = page.url();

  // Someone else sees only what was shared, and nothing about the rest.
  await signIn(context, "baker");
  await page.goto(address);
  await expect(page.getByRole("table").getByRole("rowheader")).toHaveCount(1);
  await expect(page.getByRole("table")).toContainText("Client");
  await expect(page.locator("main")).not.toContainText("Fee");
  await expect(page.getByRole("link", { name: "Import a CSV file" })).toHaveCount(0);
});

test("a second file becomes a new version of the first", async ({ page }) => {
  await page.goto("/data/import");
  await choose(page, "Item,Price\nA,1\n");
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(page.getByText("Version 1")).toBeVisible();
  await page.getByRole("link", { name: "Import a CSV file" }).click();
  await choose(page, "Item,Price\nA,2\nB,3\n", "other.csv");
  await page.getByRole("combobox", { name: "Save as" }).selectOption({ index: 1 });
  await expect(page.getByRole("textbox", { name: "Name of the dataset" })).toHaveValue("clients");
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(page.getByText("Version 2")).toBeVisible();
});

test("a file that cannot be used is refused with the reason, and another can be chosen", async ({
  page,
}) => {
  await page.goto("/data/import");
  const alert = page.getByRole("alert");
  await choose(page, "a,b\n1,2\n1,2,3\n");
  await expect(alert).toContainText("more or fewer cells");
  await expect(alert).toContainText("line 3");
  await choose(page, Buffer.from([0x61, 0x0a, 0xc7, 0xe1]));
  await expect(alert).toContainText("CSV UTF-8");
  await choose(page, "x".repeat(1_000_001));
  await expect(alert).toContainText("too big");
  await choose(page, "a\n1\n", "table.xlsx");
  await expect(alert).toContainText("ends in .csv");
  await choose(page, FILE);
  await expect(page.getByRole("heading", { name: "Check your data" })).toBeVisible();

  // What the person has to correct is said next to the button. "Fee" is there, and nobody could see the difference.
  await page.getByRole("textbox", { name: "Column name" }).first().fill("fee\u200b");
  await page.getByRole("button", { name: "Import this data" }).click();
  await expect(alert).toContainText("a name of its own");
});

test("a file can be dropped", async ({ page }) => {
  await page.goto("/data/import");
  const files = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["Item,Price\nA,1\n"], "dropped.csv"));
    return transfer;
  });
  await page.getByText("Drop a CSV file here").dispatchEvent("drop", { dataTransfer: files });
  await expect(page.getByRole("textbox", { name: "Name of the dataset" })).toHaveValue("dropped");
});

test.describe("on a server that cannot answer questions", () => {
  test.use({ hasModel: false });

  test("says so, and invents nothing", async ({ page }) => {
    await page.goto("/data/example-campaigns");
    await expect(page.getByText(/This server has no AI model/)).toBeVisible();
    const response = await page.request.post("/api/datasets/query", {
      data: { datasetId: "example-campaigns", text: "Total spend" },
    });
    expect(response.status()).toBe(503);
    // The box is there for what needs no model: what somebody says about themselves. A question about the data gets no made-up answer in it.
    await page.getByRole("textbox").fill("Total spend");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("log")).toContainText(/AI/);
    await expect(page.getByRole("log")).not.toContainText(/\d/);
    await expect(page.getByRole("region", { name: "Answer" })).toHaveCount(0);
  });
});

test.describe("a team operator", () => {
  test.use({ as: "baker" });

  test("cannot import, or find what is only for the owner", async ({ page }) => {
    await page.goto("/data/import");
    await expect(page.getByText("Your account can't import data. Ask the owner.")).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await page.goto("/data/example-invoices");
    await expect(page.locator("main")).not.toContainText("Amount");
    await expect(page.getByText("Your data could not be loaded.")).toBeVisible();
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

    test("importing is accessible and fits every screen", async ({ page }) => {
      await page.goto("/data/example-listings");
      await expect(page.getByRole("table")).toBeVisible();
      await expectAccessible(page);
      await page.goto("/data/import");
      await choose(page, "a,b\n1\n");
      await expect(page.getByRole("alert")).toBeVisible();
      await expectAccessible(page);
      await choose(page, FILE);
      await expect(page.getByRole("combobox").first()).toBeVisible();
      await expectAccessible(page);
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflow(page)).toBe(0);
        if (process.env.SHOTS) {
          await page.screenshot({
            path: `${process.env.SHOTS}/import-${locale}-${colorScheme}-${width}.png`,
            fullPage: true,
          });
        }
      }
    });
  });
}
