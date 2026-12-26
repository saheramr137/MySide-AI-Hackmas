import { genericTasks } from "@myside/contracts/fixtures";
import { expect, test } from "vitest";
import {
  arrangeTasks,
  describeView,
  originalView,
  urgentCardsView,
} from "@/features/workspace/local-view";

const titles = (tasks: readonly { title: string }[]) => tasks.map((task) => task.title);

test("urgent first keeps every task, is stable, and leaves the source order alone", () => {
  expect(titles(arrangeTasks(genericTasks, "urgent-first"))).toEqual([
    "Review proposal",
    "Prepare notes",
    "Update tracker",
  ]);
  expect(titles(genericTasks)).toEqual(["Prepare notes", "Review proposal", "Update tracker"]);
});

test("describes views in plain words", () => {
  expect(describeView(originalView)).toBe("a table in the original order");
  expect(describeView(urgentCardsView)).toBe("cards with urgent tasks first");
});
