import type { PreviewRequest } from "@myside/contracts";
import { describe, expect, test } from "vitest";
import { ar } from "@/i18n/ar";
import { en } from "@/i18n/en";
import { bakeryWordsIn } from "../../../api/tests/bakery-words";
import { interpretPhrases } from "../../../api/src/modules/agent/phrases";

/*
 * Every text of the product, in both languages. MySide is for people of any trade, so none of its own words belong to one. What is
 * shown of people's data is not in these files, and never changed.
 */

/** Stands in for whatever a text is given: a name, a number, or a function that formats one. */
const anything: unknown = new Proxy(() => "9", {
  get: (_target, key) =>
    key === Symbol.toPrimitive || key === "toString" ? () => "9" : key === "length" ? 1 : anything,
});

/** Every text with the way to it. A text that depends on numbers is read for each form that they can take. */
function textsOf(value: unknown, path = ""): [path: string, text: string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") {
    const say = value as (...given: unknown[]) => unknown;
    const forms = [-1, 0, 1, 2, 5, 40].flatMap((count) =>
      [count, String(count), "en", null, anything].flatMap((first) =>
        [
          [first, count, String],
          [first, String],
        ].map((given) => {
          try {
            return say(...given);
          } catch {
            return null;
          }
        }),
      ),
    );
    const texts = [...new Set(forms.filter((form) => typeof form === "string"))];
    if (texts.length === 0) throw new Error(`${path} says nothing`);
    return texts.map((text) => [path, text]);
  }
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inside]) => textsOf(inside, `${path}.${key}`));
}

describe.each([
  ["English", en],
  ["Arabic", ar],
])("in %s", (language, messages) => {
  const texts = textsOf(messages);

  test("no text of the product speaks of a bakery", () => {
    expect(texts.length).toBeGreaterThan(900);
    expect(texts.filter(([, text]) => bakeryWordsIn(text).length > 0)).toEqual([]);
  });

  test("each account is called by what it does", () => {
    expect(messages.session.roles).toEqual(
      language === "English"
        ? { owner: "Owner", baker: "Team operator", personal: "Personal account" }
        : { owner: "المالك", baker: "مسؤول التشغيل", personal: "حساب شخصي" },
    );
  });

  const locale = language === "English" ? "en" : "ar";
  const requests: [PreviewRequest["workspace"], string][] = [
    ...messages.agent.requests.orders.map((request) => ["orders", request] as const),
    ...messages.readyViews.orders.map(({ request }) => ["orders", request] as const),
    ...messages.agent.requests.tasks.map((request) => ["tasks", request] as const),
    ...messages.readyViews.tasks.map(({ request }) => ["tasks", request] as const),
  ].map(([workspace, request]) => [workspace, request]);
  test.each(requests)("in %s, “%s” is understood without a model", async (workspace, request) => {
    const answer = await interpretPhrases(
      { workspace, request, locale },
      { role: "owner", currentView: null },
    );
    expect(["view", "question"]).toContain(answer.kind);
  });
});
