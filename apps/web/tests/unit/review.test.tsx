import type { AssessedView, PreviewResponse, Proposal, WorkspaceId } from "@myside/contracts";
import {
  biggestOrdersPreview,
  fullTraysPreview,
  traysOfFivePreview,
  urgentTasksPreview,
} from "@myside/contracts/fixtures";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { presentView } from "@/adapters/assessed-view";
import { ordersToDataset } from "@/adapters/orders";
import { createSampleAgent } from "@/features/agent/sample/sample-agent";
import { KeptViewsProvider } from "@/features/workspace/kept-views";
import { useReview } from "@/features/workspace/use-review";
import { Workspace } from "@/features/workspace/workspace";
import { ar } from "@/i18n/ar";
import { en } from "@/i18n/en";
import { I18nProvider, useI18n, type I18n } from "@/i18n/i18n";

function start(proposal: Proposal) {
  function Harness() {
    const review = useReview("orders", ordersToDataset([], proposal.basedOn.clock, useI18n()));
    return (
      <>
        <button onClick={() => review.propose("My request", proposal)}>Propose</button>
        <Workspace
          title="Orders"
          shown={review.shown}
          isOriginal={review.isOriginal}
          review={review.review}
          onChoose={review.choose}
          onKeep={review.keep}
          onCancel={review.cancel}
          onRestore={review.restore}
        />
      </>
    );
  }
  render(
    <I18nProvider>
      <KeptViewsProvider>
        <Harness />
      </KeptViewsProvider>
    </I18nProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Propose" }));
}

const keepButton = () => screen.queryByRole("button", { name: /^Keep/ });
const later: AssessedView = {
  ...fullTraysPreview.requested,
  risks: [{ kind: "hides_later_orders", severity: "warning", orderIds: ["john-001"] }],
};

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

  test("trays larger than the confirmed oven cannot", () => {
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

const i18n = (t: I18n["t"]) => ({ t, formatNumber: String });

describe("ViewSpec becomes a view", () => {
  test.each([
    ["tasks", urgentTasksPreview, ["Review proposal", "Prepare notes", "Update tracker"], []],
    ["orders", biggestOrdersPreview, ["John", "Sarah"], []],
    ["trays of five", traysOfFivePreview, ["Tray 1", "Tray 2", "Tray 3"], []],
    ["full trays", fullTraysPreview, ["Tray 1", "Tray 2"], ["Cookies for John"]],
  ])("%s", (_name, { requested, basedOn }, titles, omitted) => {
    const { dataset, resolved } = presentView(requested, basedOn.clock, i18n(en));
    expect(resolved.problem).toBeNull();
    expect(dataset.records.map((record) => record.title).toSorted()).toEqual(titles.toSorted());
    expect((dataset.omitted ?? []).map((record) => record.title)).toEqual(omitted);
  });

  test.each([
    [en, "full trays only"],
    [ar, "الصواني الممتلئة فقط"],
  ])("a view is named in the reader's language", (messages, title) => {
    const { requested, basedOn } = fullTraysPreview;
    expect(presentView(requested, basedOn.clock, i18n(messages)).title).toBe(title);
  });
});

test.each([
  ["orders", en],
  ["orders", ar],
  ["tasks", en],
  ["tasks", ar],
] satisfies [WorkspaceId, I18n["t"]][])(
  "every sample request for %s has an answer that satisfies the contract",
  async (workspace, t) => {
    const agent = createSampleAgent(workspace, { t });
    const { signal } = new AbortController();
    for (const request of agent.examples) {
      const response: PreviewResponse = await agent.preview({ request }, signal);
      expect(response.status, request).not.toBe("failure");
      if (response.status !== "question") continue;
      for (const choice of response.choices) expect(agent.examples).toContain(choice);
    }
  },
);
