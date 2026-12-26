import { expect, test } from "@playwright/test";

test("a client route loads directly and shows records from the API on its own origin", async ({
  page,
}) => {
  await page.goto("/orders");
  const orders = page.getByRole("table", { name: "Orders" }).getByRole("rowheader");
  await expect(orders).toHaveText(["Sarah", "John"]);
});
