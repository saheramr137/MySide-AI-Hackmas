import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { SystemStatus } from "@/features/system-status/system-status";

test("reports an unreachable API and recovers on retry", async () => {
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValue(new Response('{"status":"ok"}'));
  vi.stubGlobal("fetch", fetchMock);

  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SystemStatus />
    </QueryClientProvider>,
  );

  await screen.findByText("The API is unreachable");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("API connected")).toBeTruthy();
});
