import { expect, test } from "./app";

test("a client route loads directly and shows records from the API on its own origin", async ({
  page,
  served,
}) => {
  const sessions: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/me")) sessions.push(request.url());
  });
  await page.goto("/orders");
  const orders = page.getByRole("table", { name: "Orders" }).getByRole("rowheader");
  await expect(orders).toHaveText(["Sarah", "John"]);
  // The page asks before the app has loaded, and the app uses that answer. In development, React does everything twice.
  if (served === "production") expect(sessions).toHaveLength(1);
});
