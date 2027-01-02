import { DatasetAnswerSchema } from "@myside/contracts";
import { expect, it } from "vitest";
import { spokenSummary } from "../../src/modules/speech/spoken-summary.js";
import { by, figure, summary } from "./answers.js";

it("reads a part of a whole as a percentage in both languages, and never as an amount", () => {
  const answer = DatasetAnswerSchema.parse(
    summary({
      by: by("Team"),
      calculations: { x: ["share_of_total", "Cost"] },
      groups: [
        ["North", { x: figure("75", "%") }],
        ["South", { x: figure("25", "%") }],
      ],
    }),
  );
  const [en, ar] = (["en", "ar-EG"] as const).map(
    (locale) => spokenSummary(answer, { locale }).text,
  );
  expect(en).toMatch(/share of total Cost/);
  expect(en).toMatch(/75 percent/);
  expect(ar).toMatch(/النسبة من إجمالي/);
  expect(ar).toMatch(/75|خمسة وسبعين/);
});
