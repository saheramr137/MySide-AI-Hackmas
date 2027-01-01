import type { Order } from "@myside/contracts";
import { exampleOrders as orders } from "@myside/contracts/fixtures";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NewlyCompleted, useNewlyCompleted } from "@/features/orders/newly-completed";
import { I18nProvider } from "@/i18n/i18n";

const complete = (id: string | undefined, count: number) =>
  orders.map((order) =>
    order.id === id ? { ...order, completed: order.completed + count } : order,
  );

function Orders({ value }: { value: readonly Order[] | undefined }) {
  return <NewlyCompleted completed={useNewlyCompleted(value)} />;
}
const page = (value: readonly Order[] | undefined) => (
  <I18nProvider>
    <Orders value={value} />
  </I18nProvider>
);

const said = () => screen.getByRole("status").textContent;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("says what was completed since the orders were last read, then makes way", () => {
  const { rerender } = render(page(undefined));
  rerender(page(orders));
  expect(said()).toBe("");

  rerender(page(complete(orders[0]?.id, 1)));
  expect(said()).toContain(`Just completed: 1 unit for ${orders[0]?.customer}.`);
  act(() => void vi.advanceTimersByTime(20_000));
  expect(said()).toBe("");
});

test("says nothing when orders go back to an earlier state or new ones arrive", () => {
  const { rerender } = render(page(complete(orders[0]?.id, 1).slice(0, 1)));
  rerender(page(orders));
  expect(said()).toBe("");
});
