import { bakeryOrders, genericTasks } from "@myside/contracts/fixtures";
import { render as renderBare, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { expect, test, vi } from "vitest";
import { ordersToDataset } from "@/adapters/orders";
import { tasksToDataset } from "@/adapters/tasks";
import { DataView } from "@/features/renderer/data-view";
import type { Dataset } from "@/features/renderer/dataset";
import { registry } from "@/features/renderer/registry";
import { resolvePlan } from "@/features/renderer/render-plan";
import { en } from "@/i18n/en";
import { I18nProvider } from "@/i18n/i18n";
import { Workspace } from "@/features/workspace/workspace";

const render = (ui: ReactElement) => renderBare(ui, { wrapper: I18nProvider });
const tasks = tasksToDataset(genericTasks, en);
const orders = ordersToDataset(bakeryOrders, en);

const show = (dataset: Dataset, plan: unknown) =>
  render(<DataView dataset={dataset} resolved={resolvePlan(plan, dataset)} />);
const rowHeaders = () => screen.getAllByRole("rowheader").map((cell) => cell.textContent);

test("one renderer shows tasks and bakery orders, with only the fields asked for", () => {
  show(tasks, { component: "table", fields: ["priority"] });
  expect(rowHeaders()).toEqual(["Prepare notes", "Review proposal", "Update tracker"]);

  show(orders, { component: "cards", fields: ["pickup"] });
  const cards = within(screen.getByRole("list", { name: "Orders" }));
  expect(cards.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Sarah", "John"]);
  expect(cards.getByText("4:55 PM")).toBeTruthy();
  expect(cards.queryByText("Baked")).toBeNull();
});

test("an unknown component keeps every record visible and says what happened", () => {
  show(tasks, { component: "hologram", fields: [] });
  expect(screen.getByRole("alert").textContent).toMatch(/can't show this view/);
  expect(rowHeaders()).toHaveLength(3);
});

test("a component that crashes is contained and the records stay visible", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(registry.cards, "Block").mockImplementation(() => {
    throw new Error("broken component");
  });
  show(tasks, { component: "cards", fields: [] });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(rowHeaders()).toHaveLength(3);
});

test("markup inside data is shown as text and never becomes an element", () => {
  const title = '<img src="x" onerror="alert(1)">';
  const { container } = show(tasksToDataset([{ id: "t", title, priority: "normal" }], en), {
    component: "table",
    fields: [],
  });
  expect(screen.getByText(title)).toBeTruthy();
  expect(container.querySelector("img")).toBeNull();
});

test("an empty dataset says so", () => {
  show(ordersToDataset([], en), { component: "table", fields: [] });
  expect(screen.getByText("There are no open orders.")).toBeTruthy();
});

test("a proposal that cannot be shown can be cancelled but not kept", () => {
  const kept = { dataset: tasks, resolved: resolvePlan(null, tasks) };
  const option = {
    id: "requested",
    title: "Hologram",
    coverage: { shown: 3, total: 3, unit: "tasks" },
    hidden: [],
  };
  render(
    <Workspace
      title="Tasks"
      kept={kept}
      shown={{
        dataset: tasks,
        resolved: resolvePlan({ component: "hologram", fields: [] }, tasks),
      }}
      isOriginal
      review={{ proposal: { request: "Show a hologram", requested: option }, option }}
      onChoose={vi.fn()}
      onKeep={vi.fn()}
      onCancel={vi.fn()}
      onRestore={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Keep/ })).toBeNull();
});
