import { afterEach, expect, test, vi } from "vitest";
import { withViewTransition } from "@/lib/view-transition";

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "startViewTransition");
});

// WebKit, and so every browser on an iPhone, crashed when a proposal arrived while the sheet closed.
test("a change behind an open sheet is applied without a transition", () => {
  const startViewTransition = vi.fn((update: () => void) => update());
  Object.assign(document, { startViewTransition });
  const update = vi.fn();

  withViewTransition(update);
  expect(startViewTransition).toHaveBeenCalledTimes(1);

  const sheet = document.createElement("div");
  sheet.setAttribute("role", "dialog");
  document.body.append(sheet);
  withViewTransition(update);
  expect(startViewTransition).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledTimes(2);
});
