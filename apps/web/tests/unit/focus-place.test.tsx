import { act, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { usePlace } from "@/features/focus/use-place";

function Page() {
  const place = usePlace();
  return (
    <main id="content">
      <h2 id="view-title" tabIndex={-1}>
        {place.view ?? "first"}
      </h2>
      {place.view === "compare" && (
        <button data-control="change-0" onClick={() => place.open("records")}>
          Partner
        </button>
      )}
    </main>
  );
}
// The stand-in for a browser has no CSS. The names of controls here need no escaping.
beforeEach(() => vi.stubGlobal("CSS", { escape: (name: string) => name }));

/** The name of what has the focus. */
const focused = () =>
  document.activeElement?.id || document.activeElement?.getAttribute("data-control");
const start = () => {
  const router = createMemoryRouter([{ path: "/data", element: <Page /> }], {
    initialEntries: ["/data?view=compare"],
  });
  render(<RouterProvider router={router} />);
  return router;
};

it("gives the focus back to the control with which somebody left", async () => {
  const router = start();
  const line = screen.getByRole("button", { name: "Partner" });
  act(() => line.focus());
  act(() => line.click());
  await waitFor(() => expect(focused()).toBe("view-title"));
  await act(() => router.navigate(-1));
  await waitFor(() => expect(focused()).toBe("change-0"));
});

it("also gives it back if they return before the place that they opened was drawn", async () => {
  const router = start();
  const line = screen.getByRole("button", { name: "Partner" });
  act(() => line.focus());
  // Nothing is drawn as long as they are there.
  const drawing = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(0);
  act(() => line.click());
  expect(screen.getByRole("heading").textContent).toBe("records");
  drawing.mockRestore();
  await act(() => router.navigate(-1));
  await waitFor(() => expect(focused()).toBe("change-0"));
});
