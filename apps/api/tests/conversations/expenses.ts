import { plan, startTalk, type Call, type Table } from "./talk.js";

/* Made-up tables for answers about parts of a whole, about a limit, and about what goes on from an answer. */

/** What somebody has spent in four months. One record of December has no amount. */
export const EXPENSES: Table = {
  title: "Expenses",
  columns: ["Date", "What", "Category", "Amount (EGP)", "Paid by card"],
  rows: [
    ["2026-09-02", "Rent", "Home", "7500", "no"],
    ["2026-09-06", "Groceries", "Food", "1240.75", "yes"],
    ["2026-09-19", "Cinema", "Fun", "360", "yes"],
    ["2026-10-02", "Rent", "Home", "7500", "no"],
    ["2026-10-08", "Groceries", "Food", "1385.5", "yes"],
    ["2026-11-02", "Rent", "Home", "7920", "no"],
    ["2026-11-09", "Groceries", "Food", "1296.4", "yes"],
    ["2026-11-21", "Coat", "Clothes", "2150", "yes"],
    ["2026-12-03", "Rent", "Home", "7800", "no"],
    ["2026-12-07", "Groceries", "Food", "1502.1", "yes"],
    ["2026-12-15", "Theatre", "Fun", "680", "yes"],
    ["2026-12-22", "Internet", "Home", "", "yes"],
  ],
  shared: ["Category", "Paid by card"],
};

/** A trade that has nothing to do with it, in other words and another currency. */
export const WARDS: Table = {
  title: "Shifts",
  columns: ["Started", "Ward", "Nurse hours", "Transferred"],
  rows: [
    ["2026-10-03", "North", "30", "no"],
    ["2026-10-09", "South", "50", "yes"],
    ["2026-10-14", "East", "20", "no"],
    ["2026-11-04", "North", "10", "no"],
    ["2026-11-12", "South", "25", "no"],
    ["2026-11-20", "West", "15", "yes"],
  ],
  readings: { "Nurse hours": "quantity" },
  shared: ["Ward", "Transferred"],
};

export const AMOUNT = "Amount (EGP)";
export const december = { field: "Date", op: "equals", value: "2026-12" };
export const byCategory = (said = "category") => ({
  field: "Category",
  said,
  names: ["category", "بند", "فئة"],
});
export const total = (as = "total_amount") => ({ as, op: "sum", field: AMOUNT, asked: "whole" });
export const mostFirst = (by = "total_amount") => [{ by, direction: "desc" }];
/** What the model answered on the public page: the amount divided by itself. */
export const byItself: Call = plan({
  kind: "summary",
  where: [december],
  groupBy: [byCategory()],
  measures: [
    {
      as: "percentage",
      op: "ratio",
      of: { op: "sum", field: AMOUNT },
      per: { op: "sum", field: AMOUNT },
    },
  ],
});

export type Talk = Awaited<ReturnType<typeof startTalk>>;
/** The person says what they want to stay below, and confirms it. */
export async function setLimit(
  talk: Talk,
  text = `My December 2026 ${AMOUNT} limit is 12000 EGP.`,
) {
  const proposed = await talk.ask(text);
  if (proposed.kind !== "focus_proposal") throw new Error(JSON.stringify(proposed));
  const { conversationId, proposal } = proposed;
  const { status, body } = await talk.person.post(`/api/datasets/${talk.datasetId}/focus/confirm`, {
    ...{ conversationId, proposalId: proposal.proposalId },
    items: proposal.items.map(({ id }) => id),
  });
  if (status !== 200) throw new Error(JSON.stringify(body));
  talk.startAnew();
}
/** How the model hands over a question about a target. */
export const askTarget = (said: string): Call => ({
  tool: "remember",
  input: { parts: [{ said, is: "ask_target" }] },
});
