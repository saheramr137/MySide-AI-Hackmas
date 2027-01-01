import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { judge, secretsOf, unsupportedNumbers } from "./judge.js";
import { recordedFor } from "./recorded.js";
import { startTalk, textOf } from "./talk.js";
import { worlds } from "./worlds.js";

/*
 * Whole conversations about eight kinds of tables, through the real routes, with the plans that Gemini has proposed for them. The
 * expected results were added up from the records without the engine. Which value stands for "الموقع الإلكتروني", which line is the second,
 * and which period comes next is found by the code, so these tests prove it.
 */

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T18:00:00Z") });
});
afterAll(() => {
  vi.useRealTimers();
});

const RIGHT = {
  answers: ["correct answer"],
  // "How much is that in pounds?": nothing converts dollars, so both a question and a no are right.
  asks: ["appropriate clarification", "appropriate refusal"],
  refuses: ["appropriate refusal"],
} as const;

describe.each(worlds().map((world) => [world.key, world] as const))("%s", (key, world) => {
  it.each(world.talks.map((turns) => [turns[0]?.name ?? "", turns] as const))(
    "answers the conversation that begins with “%s”",
    async (_, turns) => {
      const talk = await startTalk(world);
      const secrets = secretsOf(world);
      let words = "";
      try {
        for (const { name, language, text, expected, picks } of turns) {
          // Nobody can ask as fast as a test.
          vi.setSystemTime(Date.now() + 60_000);
          const calls = recordedFor(`${key}/${name}`);
          if (!calls) throw new Error(`nothing recorded for ${name}`);
          words += text;
          talk.tasks.length = 0;
          let reply = await talk.ask(text, ...calls);
          if (picks !== undefined && reply.kind === "value_question") {
            const { conversationId, questionId, choices } = reply;
            // The likeliest stands first.
            expect(choices[0]?.label).toBe(picks);
            const choiceId = choices[0]?.id;
            reply = await talk.send({ conversationId, questionId, choiceId }, ...calls);
          }
          const { verdict, why } = judge(reply, expected);
          const wanted =
            RIGHT["answers" in expected ? "answers" : "asks" in expected ? "asks" : "refuses"];
          expect({ name, verdict, why }).toMatchObject({
            name,
            verdict: expect.toSatisfy((one) =>
              (wanted as readonly string[]).includes(one as string),
            ) as string,
          });
          expect(reply.language).toBe(language === "English" ? "en" : "ar");

          // The model hears nothing about the values of a column that nobody has shared, unless the person has written it.
          const told = JSON.stringify(talk.tasks).replaceAll("Africa/Cairo", "");
          expect(secrets.filter((value) => told.includes(value) && !words.includes(value))).toEqual(
            [],
          );

          if (reply.kind !== "answer") continue;
          expect(unsupportedNumbers(reply)).toEqual([]);
          for (const spoken of ["en", "ar"] as const) {
            const said = textOf(reply, spoken);
            expect(said).toMatch(/\d/);
            // Something about this answer, and never only where to find it.
            expect(said).not.toMatch(/answer is in|الإجابة في/);
            // Causes, forecasts and advice do not follow from a table.
            expect(said).not.toMatch(
              /\b(?:because of|due to|caused|expect|forecast|should|recommend)\b/i,
            );
          }
        }
      } finally {
        await talk.close();
      }
    },
    // One of the tables has 5,000 records, and is read again for each question.
    30_000,
  );
});
