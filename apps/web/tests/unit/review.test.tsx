import type { AssessedView, Proposal, ViewResponse } from "@myside/contracts";
import {
  biggestOrdersPreview,
  fullTraysPreview,
  saferTraysView,
  traysOfFivePreview,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { presentView } from "@/adapters/assessed-view";
import { ordersToDataset } from "@/adapters/orders";
import { useReview } from "@/features/workspace/use-review";
import { Workspace } from "@/features/workspace/workspace";
import { ar } from "@/i18n/ar";
import { en } from "@/i18n/en";
import { I18nProvider, useI18n, type I18n } from "@/i18n/i18n";

const saved: ViewResponse = {
  workspace: "orders",
  viewVersion: 0,
  recordsVersion: 1,
  clock: fullTraysPreview.basedOn.clock,
  current: null,
};

function start(proposal: Proposal, view = saved) {
  function Harness() {
    const state = useReview(view, ordersToDataset([], view.clock, useI18n()));
    return (
      <>
        <button onClick={() => state.propose("My request", proposal)}>Propose</button>
        <textarea aria-label="Your request" />
        <Workspace
          id="orders"
          title="Orders"
          state={state}
          isTrying={false}
          onAsk={() => undefined}
          onKeep={() => undefined}
          onCancel={state.cancel}
          onRepeat={onRepeat}
        />
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <Harness />
      </I18nProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Propose" }));
}

const onRepeat = vi.fn();
const keepButton = () => screen.queryByRole("button", { name: /^Keep/ });
const later: AssessedView = {
  ...fullTraysPreview.requested,
  risks: [{ kind: "hides_later_orders", severity: "warning", orderIds: ["john-001"] }],
};

describe("where the focus is after a review", () => {
  const end = () => {
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  };

  test("is the title, because the button that was used is gone", () => {
    start(fullTraysPreview);
    end();
    expect(document.activeElement?.id).toBe("workspace-title");
  });

  test("stays in the box if somebody writes there already", () => {
    start(fullTraysPreview);
    const box = screen.getByRole("textbox", { name: "Your request" });
    box.focus();
    end();
    expect(document.activeElement).toBe(box);
  });
});

describe("what can be kept", () => {
  test("a view that hides urgent work cannot, even without an alternative", () => {
    start({ ...fullTraysPreview, status: "warning", alternative: null });
    expect(screen.getByText(/can't be kept/)).toBeTruthy();
    expect(keepButton()).toBeNull();
    expect(screen.queryByRole("button", { name: /safer/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  test("a view that hides later work can, and the button says how much", () => {
    start({ ...fullTraysPreview, status: "warning", requested: later, alternative: null });
    expect(keepButton()?.textContent).toBe("Keep with 2 hidden");
  });

  test("batches larger than the confirmed capacity cannot", () => {
    start({
      ...traysOfFivePreview,
      status: "warning",
      alternative: null,
      requested: {
        ...traysOfFivePreview.requested,
        risks: [{ kind: "exceeds_oven_capacity", severity: "blocking", confirmedCapacity: 4 }],
      },
    });
    expect(screen.getByText(/larger than the 4 you confirmed/)).toBeTruthy();
    expect(keepButton()).toBeNull();
  });

  test("a view this version of the app cannot display cannot", () => {
    const view = { ...biggestOrdersPreview.requested.view, layout: "hologram" };
    const requested = { ...biggestOrdersPreview.requested, view } as unknown as AssessedView;
    start({ ...biggestOrdersPreview, requested });
    expect(screen.getByRole("alert").textContent).toMatch(/can't show this view/);
    expect(keepButton()).toBeNull();
  });
});

test("a proposal made before the records changed must be previewed again", () => {
  start(traysOfFivePreview, { ...saved, recordsVersion: 2 });
  expect(screen.getByText("Something changed since this preview.")).toBeTruthy();
  expect(keepButton()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Preview again" }));
  expect(onRepeat).toHaveBeenCalledWith("My request");
});

test("a saved view that has started to hide urgent work says so", () => {
  start(traysOfFivePreview, { ...saved, viewVersion: 1, current: fullTraysPreview.requested });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByText(/now hides urgent work/)).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe(
    "Current view: full batches only. 12 of 14 visible — 2 hidden.",
  );
});

test("with a safer version from the server, it is offered beside the warning and not used by itself", () => {
  const current = fullTraysPreview.requested;
  start(traysOfFivePreview, { ...saved, viewVersion: 1, current, safer: saferTraysView });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  const warning = screen.getByRole("alert");
  expect(warning.textContent).toContain("Out of sight: 2 units for John");
  expect(warning.textContent).toContain("14 of 14 visible");
  expect(screen.getByRole("button", { name: "Use the safer version" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("Current view: full batches only.");
});

const i18n = (t: I18n["t"]) => ({ t, formatNumber: String });

describe("ViewSpec becomes a view", () => {
  test.each([
    ["tasks", urgentTasksPreview, ["Review proposal", "Prepare notes", "Update tracker"], []],
    ["orders", biggestOrdersPreview, ["John", "Sarah"], []],
    ["batches of five", traysOfFivePreview, ["Batch 1", "Batch 2", "Batch 3"], []],
    ["full batches", fullTraysPreview, ["Batch 1", "Batch 2"], ["Units for John"]],
  ])("%s", (_name, { requested, basedOn }, titles, omitted) => {
    const { dataset, resolved } = presentView(requested, basedOn.clock, i18n(en));
    expect(resolved.problem).toBeNull();
    expect(dataset.records.map((record) => record.title).toSorted()).toEqual(titles.toSorted());
    expect((dataset.omitted ?? []).map((record) => record.title)).toEqual(omitted);
  });

  test.each([
    [en, "full batches only"],
    [ar, "الدفعات الممتلئة فقط"],
  ])("a view is named in the reader's language", (messages, title) => {
    const { requested, basedOn } = fullTraysPreview;
    expect(presentView(requested, basedOn.clock, i18n(messages)).title).toBe(title);
  });
});
