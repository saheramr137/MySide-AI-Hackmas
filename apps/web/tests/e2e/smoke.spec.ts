import { expect, test } from "@playwright/test";

test("the web app loads and reaches the API on its own origin", async ({ page }) => {
  const health = page.waitForResponse((response) => response.url().endsWith("/api/health"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  expect(await (await health).json()).toEqual({ status: "ok" });
});
