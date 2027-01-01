import type { AssessedView, Order } from "@myside/contracts";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { NewOrders } from "@/features/orders/new-orders";
import { DeadlineBrief } from "@/features/orders/deadline-brief";
import { RiskNotice } from "@/features/workspace/verdict";
import { I18nProvider } from "@/i18n/i18n";

/** One more for each minute after 5 PM. */
const orders: Order[] = Array.from({ length: 40 }, (_, index) => ({
  ...{ id: `order-${index}`, customer: `Customer ${index}`, quantity: 2, completed: 0 },
  pickupTime: `17:${10 + index}`,
}));
const hidden = orders.toReversed().map(({ id, customer, quantity, pickupTime }) => ({
  ...{ orderId: id, customer, quantity, pickupTime },
}));
const simulation = { unit: "cookies" as const, total: 80, shown: 0, hidden };

beforeEach(() => {
  document.documentElement.lang = "en";
});

test("many new orders are counted, and a few are named", () => {
  const { rerender } = render(<NewOrders arrived={orders} simulation={simulation} />, {
    wrapper: I18nProvider,
  });
  const said = () => screen.getByRole("status").textContent;
  expect(said()).toBe("40 orders have just arrived.Your view leaves some of them out.");
  rerender(<NewOrders arrived={orders} simulation={{ ...simulation, hidden: [] }} />);
  expect(said()).toContain("Your view keeps them all in sight.");
  rerender(<NewOrders arrived={orders.slice(0, 3)} simulation={null} />);
  expect(said()).toContain("Customer 2");
});

test("the deadlines that have no room are named up to a limit, and the rest are counted", () => {
  render(<DeadlineBrief orders={orders} clock="16:40" />, { wrapper: I18nProvider });
  const [narrow, wide] = screen.getAllByText(/^Also due/).map((element) => element.textContent);
  expect(narrow).toContain("Customer 5, due at 5:15 PM, and 34 more.");
  expect(wide).toContain("Customer 7, due at 5:17 PM, and 32 more.");
});

test("nothing is said to be completed before the first order", () => {
  const { rerender } = render(<DeadlineBrief orders={[]} clock="16:40" />, {
    wrapper: I18nProvider,
  });
  expect(screen.getByText("No orders yet.")).toBeTruthy();
  const completed = orders.map((order) => ({ ...order, completed: order.quantity }));
  rerender(<DeadlineBrief orders={completed} clock="16:40" />);
  expect(screen.getByText("Everything is completed.")).toBeTruthy();
});

test.each([
  ["en", "And 34 orders besides."],
  ["ar", "وغيرها: ٣٤ طلبًا."],
])("hidden orders are named from the first that is due, in %s", (locale, rest) => {
  document.documentElement.lang = locale;
  const assessed = { simulation, risks: [] } as unknown as AssessedView;
  render(<RiskNotice assessed={assessed} blocked title="Hidden" />, { wrapper: I18nProvider });
  expect(screen.getAllByText(/Customer/)).toHaveLength(6);
  expect(screen.getAllByText(/Customer/)[0]?.textContent).toContain("Customer 0");
  expect(screen.getByText(rest)).toBeTruthy();
});
