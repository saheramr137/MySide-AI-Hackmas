import { expect, signIn, test } from "./app";

test("an owner returns the demonstration to its start, for everyone", async ({
  page,
  browser,
  baseURL,
}) => {
  const operatorContext = await browser.newContext({ baseURL });
  await signIn(operatorContext, "baker");
  const completed = await operatorContext.request.post("/api/trays/complete", {
    data: {
      ...{ actionId: crypto.randomUUID(), expectedRecordsVersion: 1 },
      ...{ capacity: 6, trayNumber: 1 },
    },
  });
  expect(completed.ok()).toBe(true);
  const operator = await operatorContext.newPage();
  await operator.goto("/orders");
  await expect(operator.getByRole("row").filter({ hasText: "Sarah" })).toContainText("4 of 4");

  await page.goto("/settings");
  await page.getByRole("button", { name: "Reset the example records" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Reset the example records" }).click();
  await page.getByRole("button", { name: "Reset for everyone" }).click();
  await expect(page.getByText(/^Done\./)).toBeVisible();
  await expect(operator.getByRole("row").filter({ hasText: "Sarah" })).toContainText("0 of 4", {
    timeout: 10_000,
  });

  await operator.goto("/settings");
  await expect(operator.getByRole("heading", { name: "What MySide remembers" })).toBeVisible();
  await expect(operator.getByRole("button", { name: "Reset the example records" })).toHaveCount(0);
  await operatorContext.close();
});

test.describe("without a session", () => {
  test.use({ as: null });

  test("real sign-in is offered where it exists, and a failed one is explained", async ({
    page,
  }) => {
    // This server has no WorkOS account, so only its answer about that is replaced.
    await page.route("**/api/session/options", (route) =>
      route.fulfill({ json: { workos: true, visitorDemo: false, demoUsers: [] } }),
    );
    await page.goto("/orders");
    const button = page.getByRole("link", { name: "Continue to sign in" });
    await expect(button).toHaveAttribute("href", "/api/session/sign-in");
    await expect(page.getByRole("alert")).toHaveCount(0);

    await page.goto("/orders?signin=failed");
    await expect(page.getByRole("alert")).toContainText("You can try again.");
    await page.goto("/orders?signin=denied");
    await expect(page.getByRole("alert")).toContainText("This account has no access to MySide.");
    await expect(button).toBeVisible();
  });
});
