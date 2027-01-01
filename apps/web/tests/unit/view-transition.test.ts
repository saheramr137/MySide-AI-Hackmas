import { afterEach, expect, test, vi } from "vitest";
import { withViewTransition } from "@/lib/view-transition";

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "startViewTransition");
});

// WebKit, and so every browser on an iPhone, crashed when a proposal arrived while the sheet closed.
test("a change behind an open sheet is applied without a transition", () => {
  const startViewTransition = vi.fn((update: () => void) => {
    update();
    // As a browser reports one that another has ended. Nobody has to hear of it.
    return { ready: Promise.reject(new DOMException("Transition was skipped", "AbortError")) };
  });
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
