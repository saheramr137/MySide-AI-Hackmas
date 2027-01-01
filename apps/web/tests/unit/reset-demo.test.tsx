import type { Order } from "@myside/contracts";
import { exampleOrders, DEMO_CLOCK } from "@myside/contracts/fixtures";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { ResetDemo } from "@/features/settings/reset-demo";
import { I18nProvider } from "@/i18n/i18n";
import { createQueryClient } from "@/lib/queries";

const imported: Order = {
  ...{ id: "from-outside", customer: "Mona", quantity: 6, completed: 2, pickupTime: "18:00" },
};
const answer = (status: number, body: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
const ordersAnswer = (orders: readonly Order[]) =>
  answer(200, {
    ...{ demoClock: DEMO_CLOCK, recordsVersion: 1, orders },
    totalQuantity: orders.reduce((sum, { quantity }) => sum + quantity, 0),
  });

function start(orders: readonly Order[], reset: () => Promise<Response>) {
  const resets = vi.fn(reset);
  vi.stubGlobal("fetch", (path: string) =>
    path === "/api/demo/reset" ? resets() : ordersAnswer(orders),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <I18nProvider>
        <ResetDemo />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return resets;
}

beforeEach(() => {
  document.documentElement.lang = "en";
});

test("with only made-up orders, it is offered and works", async () => {
  const resets = start(exampleOrders, () => ordersAnswer(exampleOrders));
  fireEvent.click(await screen.findByRole("button", { name: "Reset the example records" }));
  fireEvent.click(screen.getByRole("button", { name: "Reset for everyone" }));
  expect(await screen.findByText(/^Done\./)).toBeTruthy();
  expect(resets).toHaveBeenCalledOnce();
});

test.each([
  ["en", "Imported orders are protected"],
  ["ar", "الطلبات المستوردة محمية"],
])("with an imported order it is explained instead of offered, in %s", async (locale, title) => {
  document.documentElement.lang = locale;
  const resets = start([...exampleOrders, imported], () => ordersAnswer(exampleOrders));
  expect(await screen.findByText(title)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(resets).not.toHaveBeenCalled();
});

test("an order that arrived at the last moment is explained as well, and offers no retry", async () => {
  start(exampleOrders, () =>
    answer(409, { error: { code: "RECORDS_PROTECTED", message: "Refused" } }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Reset the example records" }));
  fireEvent.click(screen.getByRole("button", { name: "Reset for everyone" }));
  expect(await screen.findByText("Imported orders are protected")).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
});
