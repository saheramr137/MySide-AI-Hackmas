import { afterEach, expect, it, vi } from "vitest";
import { answerIn, plan, startTalk } from "./talk.js";

/* Sentences are a help. If they cannot be written, the person still gets the right result, and nothing about it is logged. */

vi.mock("../../src/modules/dataset-api/answer-text.js", async (original) => ({
  ...(await original()),
  answerText: () => {
    throw new RangeError("Mona earned 700");
  },
}));
afterEach(() => vi.restoreAllMocks());

it("a result without sentences is still an answer", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const talk = await startTalk({
    title: "Pay",
    columns: ["Name", "Paid (EGP)"],
    rows: [
      ["Mona", "700"],
      ["Karim", "500"],
    ],
  });
  const answer = answerIn(
    await talk.ask(
      "All paid",
      plan({ kind: "summary", measures: [{ as: "paid", op: "sum", field: "Paid (EGP)" }] }),
    ),
  );
  await talk.close();
  expect(answer.result).toMatchObject({ groups: [{ figures: { paid: { value: "1200" } } }] });
  expect(answer.told).toEqual([
    { kind: "answer", text: { en: "The answer is in the table.", ar: "الإجابة في الجدول." } },
  ]);
  expect(answer.followUps).toEqual([]);
  expect(logged.mock.calls).toEqual([["Answer text failed: RangeError"]]);
});
