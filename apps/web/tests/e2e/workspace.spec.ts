import type { Page } from "@playwright/test";
import { expect, test } from "./app";

const ORIGINAL = ["Prepare notes", "Review proposal", "Update tracker"];
const URGENT_FIRST = ["Review proposal", "Prepare notes", "Update tracker"];

const rows = (page: Page) => page.getByRole("table", { name: "Tasks" }).getByRole("rowheader");
const cards = (page: Page) => page.getByRole("list", { name: "Tasks" }).getByRole("heading");
const URGENT_REQUEST = "Show my tasks as cards, urgent ones first";
const BIGGEST_REQUEST = "Show the biggest orders first, as cards";

const proposal = (page: Page) => page.getByRole("group", { name: "Proposed view" });

test("previewing shows urgent cards, and cancelling restores the original table", async ({
  page,
}) => {
  await page.goto("/tasks");
  await expect(rows(page)).toHaveText(ORIGINAL);

  await page.getByRole("button", { name: URGENT_REQUEST }).click();
  await expect(cards(page)).toHaveText(URGENT_FIRST);
  await expect(page.getByRole("status")).toHaveText("Previewing: cards, urgent first.");

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveText(ORIGINAL);
  await expect(cards(page)).toHaveCount(0);
  await expect(proposal(page)).toHaveCount(0);
});

test("the whole flow works by keyboard, and focus is never lost", async ({ page }) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: URGENT_REQUEST }).focus();
  await page.keyboard.press("Enter");
  await expect(proposal(page)).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: /^As you asked/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Keep this view" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeFocused();
  await expect(cards(page)).toHaveText(URGENT_FIRST);
  await expect(page.getByRole("status")).toHaveText("Current view: cards, urgent first.");
});

test("on a 320 px phone the agent opens as a sheet and hands over to the preview", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/tasks");
  const trigger = page.getByRole("button", { name: "Change how this looks" });

  await trigger.click();
  await expect(page.getByRole("dialog", { name: "MySide agent" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.getByRole("button", { name: URGENT_REQUEST }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(proposal(page)).toBeFocused();
  await expect(cards(page)).toHaveText(URGENT_FIRST);

  // Only the proposal's own actions compete for attention during a preview.
  await expect(trigger).toHaveCount(0);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test("the theme choice survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "Use light theme" })).toBeVisible();
});

test("orders use the same preview flow, and each workspace keeps its own view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/orders");
  await page.getByRole("button", { name: "Change how this looks" }).click();
  await page.getByRole("button", { name: BIGGEST_REQUEST }).click();
  await page.getByRole("button", { name: "Keep this view" }).click();

  const orderCards = page.getByRole("list", { name: "Orders" }).getByRole("heading");
  await expect(orderCards).toHaveText(["John", "Sarah"]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  await page.getByRole("link", { name: "Tasks" }).click();
  await expect(rows(page)).toHaveText(ORIGINAL);
  await page.getByRole("link", { name: "Orders" }).click();
  await expect(orderCards).toHaveText(["John", "Sarah"]);

  await page.getByRole("button", { name: "Restore original view" }).click();
  await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeFocused();
});

test("when orders cannot load, the page explains it and recovers on retry", async ({ page }) => {
  await page.route("**/api/orders", (route) => route.abort());
  await page.goto("/orders");
  await expect(page.getByRole("status")).toHaveText("Your orders could not be loaded.");

  await page.unroute("**/api/orders");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("table", { name: "Orders" })).toBeVisible();
});

test("with 150% text beside the agent, deadline labels stay apart", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/orders");
  await page.addStyleTag({ content: "html { font-size: 150% }" });
  const names = page.getByRole("list", { name: "Upcoming deadlines" }).getByRole("paragraph");
  await expect(names.first()).toBeVisible();
  const overlaps = await names.evaluateAll((labels) => {
    const boxes = labels.map((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      return range.getBoundingClientRect();
    });
    return boxes.flatMap((a, index) =>
      boxes
        .slice(index + 1)
        .filter(
          (b) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3,
        ),
    ).length;
  });
  expect(overlaps).toBe(0);
});
