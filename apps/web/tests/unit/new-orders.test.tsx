import type { Order, Simulation } from "@myside/contracts";
import { bakeryOrders, incomingOrder } from "@myside/contracts/fixtures";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NewOrders, useNewOrders } from "@/features/orders/new-orders";
import { I18nProvider } from "@/i18n/i18n";

interface Props {
  value: readonly Order[] | undefined;
  simulation?: Simulation | null;
}
function Orders({ value, simulation = null }: Props) {
  return <NewOrders arrived={useNewOrders(value)} simulation={simulation} />;
}
const page = (props: Props) => (
  <I18nProvider>
    <Orders {...props} />
  </I18nProvider>
);
const said = () => screen.getByRole("status").textContent;
const { id: orderId, customer, quantity, pickupTime } = incomingOrder;
const all = [...bakeryOrders, incomingOrder];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("a new order is announced, then makes way, and the first ones are not", () => {
  const { rerender } = render(page({ value: undefined }));
  rerender(page({ value: bakeryOrders }));
  expect(said()).toBe("");
  rerender(page({ value: all }));
  expect(said()).toBe("New order: 3 cookies for Layla, pickup at 5:05 PM.");
  act(() => void vi.advanceTimersByTime(20_000));
  expect(said()).toBe("");
  rerender(page({ value: bakeryOrders }));
  expect(said()).toBe("");
});

test("it says whether the person's own view shows the order", () => {
  const { rerender } = render(page({ value: bakeryOrders }));
  const simulation = { unit: "cookies" as const, total: 17, shown: 17, hidden: [] };
  rerender(page({ value: all, simulation }));
  expect(said()).toContain("Your view keeps it in sight.");
  const hidden = [{ orderId, customer, quantity, pickupTime }];
  rerender(page({ value: all, simulation: { ...simulation, shown: 14, hidden } }));
  expect(said()).toContain("Your view leaves it out.");
});
