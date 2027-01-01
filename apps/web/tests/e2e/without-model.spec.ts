import { expect, test } from "./app";

test.use({ as: "baker", hasModel: true });

// The stand-in for Gemini refuses every request that no test has scripted.
test("when the AI cannot answer, a set phrase still works and is never called AI", async ({
  page,
}) => {
  await page.goto("/orders");
  const request = page.getByRole("textbox", { name: "What would you like to change?" });
  await request.fill("Put my morning in order");
  await request.press("Enter");
  const log = page.getByRole("log");
  await expect(log).toContainText("The AI is unavailable right now");
  await expect(log).toContainText("Your request is saved here.");

  await log.getByRole("button", { name: "Only show full batches" }).click();
  await expect(log.getByRole("article").last()).toContainText("No AI answered this.");
  await expect(page.getByText("This view can't be kept. It hides urgent work.")).toBeVisible();
  await page.getByRole("button", { name: "Show the safer version" }).click();
  await page.getByRole("button", { name: "Keep this view" }).click();
  await expect(page.getByText(/^Current view:/)).toBeVisible();
});

test("asking the AI again replaces the matched phrase with its answer", async ({
  page,
  providers,
}) => {
  await page.goto("/orders");
  await page.getByRole("button", { name: "Only show full batches" }).click();
  const log = page.getByRole("log");
  await expect(log).toContainText("No AI answered this.");

  providers.will("ask_question", { question: "How many fit in one batch?", choices: ["6"] });
  await log.getByRole("button", { name: "Ask the AI again" }).click();
  await expect(log).toContainText("How many fit in one batch?");
  await expect(log).not.toContainText("No AI answered this.");
});
