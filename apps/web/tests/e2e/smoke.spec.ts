import { expect, test } from "@playwright/test";

test("the web app loads and reaches the API on its own origin", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "MySide AI" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("API connected");
});
