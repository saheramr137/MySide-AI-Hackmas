import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import type { FocusProposal } from "@myside/contracts";
import { afterEach, expect, test } from "vitest";
import { FocusProposalCard } from "@/features/focus/proposal";
import { I18nProvider } from "@/i18n/i18n";

const proposal: FocusProposal = {
  proposalId: "p-1",
  action: "remember",
  items: [
    {
      id: "i-1",
      content: { kind: "look", prefer: "charts" },
      text: { en: "You prefer charts", ar: "بتفضل الرسوم البيانية" },
      replaces: null,
    },
  ],
  effects: [],
  asksCoverage: null,
  notes: [],
  understoodBy: "model",
};
const show = (more: Partial<FocusProposal>, settled?: "saved") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <FocusProposalCard
          datasetId="d-1"
          conversationId="c-1"
          proposal={{ ...proposal, ...more }}
          disabled={false}
          settled={settled}
          onSettled={() => {}}
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
afterEach(() => {
  document.documentElement.lang = "en";
});

test("a card says what it does not include, in the person's own words", () => {
  show({ leftOut: ["compare by channel", "وقسمهم حسب الفرع"] });
  const card = screen.getByRole("group", { name: "Shall I remember this about you?" });
  within(card).getByText("Not included");
  within(card).getByText(/^“.compare by channel.”$/);
  within(card).getByText(/وقسمهم حسب الفرع/);
  within(card).getByText("Say it on its own, or in other words.");
  // It is no part that could be kept.
  expect(within(card).getAllByRole("checkbox")).toHaveLength(1);
});

test("it still says so after a yes, and also in Arabic and before something is forgotten", () => {
  show({ leftOut: ["compare by channel"] }, "saved");
  screen.getByText("Not included");
  document.documentElement.lang = "ar";
  show({ action: "forget", leftOut: ["ورّيني جداول"] });
  screen.getByText("لم يدخل في هذا");
  screen.getByText(/^«.ورّيني جداول.»$/);
});

test("without anything missing there is no such part", () => {
  show({});
  expect(screen.queryByText("Not included")).toBeNull();
});
