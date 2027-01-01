import type { FocusContent, FocusItem } from "@myside/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContentFields, isFilled } from "@/features/focus/content-fields";
import { KnownItem } from "@/features/focus/known";
import { I18nProvider } from "@/i18n/i18n";

/* A situation in "What I remember": what it says, what can be changed, and how somebody gets to its page. */

afterEach(cleanup);
type Situation = Extract<FocusContent, { kind: "situation" }>;
const content: Situation = {
  ...{ kind: "situation", when: "when I present to the board" },
  then: { view: "compare", length: "short" },
};
const item: FocusItem = {
  ...{ id: "s-1", version: 1, content, said: null, isUsable: true, problem: null, watch: null },
  text: { en: "When I present to the board: Compare and short answers", ar: "…" },
  effect: { en: "Only when you say that you are in this situation.", ar: "…" },
  dataset: { id: "d-1", title: "Sessions" },
  confirmedAt: "2027-01-01T08:00:00Z",
};

describe("a situation", () => {
  it("leads to its page", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider>
          <MemoryRouter>
            <ul>
              <KnownItem item={item} />
            </ul>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Use it now" }).getAttribute("href")).toBe(
      "/data/d-1?now=s-1",
    );
  });

  it("can be changed part by part, and what is as usual is left out", () => {
    const onChange = vi.fn<(content: FocusContent) => void>();
    const options = {
      ...{ measures: [], flags: [], periods: [] },
      breakdowns: ["Room", "Coach"],
    };
    function Form() {
      const [now, setNow] = useState<FocusContent>(content);
      return (
        <I18nProvider>
          <ContentFields
            content={now}
            options={options}
            onChange={(next) => {
              setNow(next);
              onChange(next);
            }}
          />
        </I18nProvider>
      );
    }
    render(<Form />);
    const last = () => onChange.mock.lastCall?.[0] as Situation;
    fireEvent.change(screen.getByLabelText("You prefer"), { target: { value: "charts" } });
    expect(last().then).toMatchObject({ view: "compare", length: "short", prefer: "charts" });
    fireEvent.change(screen.getByLabelText("Look at it by"), { target: { value: "Room" } });
    expect(last().then.by).toBe("Room");
    for (const name of ["You prefer", "Answers", "Opens with", "Look at it by"])
      fireEvent.change(screen.getByLabelText(name), { target: { value: "" } });
    // Without any wish there is nothing to keep, and without its words nobody could be in it.
    expect(Object.values(last().then).some(Boolean)).toBe(false);
    expect(isFilled(last())).toBe(false);
    expect(isFilled({ ...content, when: "" })).toBe(false);
    expect(isFilled(content)).toBe(true);
  });
});
