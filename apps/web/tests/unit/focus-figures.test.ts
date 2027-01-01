import { describe, expect, test } from "vitest";
import { amountTyped, plainText, together } from "@/features/focus/figures";

describe("an amount that somebody types", () => {
  test.each([
    ["300", "300"],
    [" 150,000 ", "150000"],
    ["12.50", "12.5"],
    ["007.0", "7"],
    ["١٢٫٥", "12.5"],
    ["٣٠٠", "300"],
  ])("%s is %s", (typed, amount) => {
    expect(amountTyped(typed)).toBe(amount);
  });

  test.each(["", "many", "-5", "1e3", "3 EGP", "1.2.3", "0"])("%s is none", (typed) => {
    expect(amountTyped(typed)).toBeNull();
  });

  test("a limit can be zero, and a target cannot", () => {
    expect([amountTyped("0", true), amountTyped("0")]).toEqual(["0", null]);
  });
});

test("an amount and its currency stay on one line, and nothing else is changed", () => {
  expect(together("60 EGP short of your 300 EGP target in 2026 by Source")).toBe(
    "60\u00a0EGP short of your 300\u00a0EGP target in 2026 by Source",
  );
  expect(plainText("Your \u2068Contribution\u2069 target")).toBe("Your Contribution target");
});
