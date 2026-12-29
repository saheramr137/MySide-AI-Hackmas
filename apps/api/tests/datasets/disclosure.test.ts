import { describe, expect, it } from "vitest";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { createVeil, soundsAlike } from "../../src/modules/datasets/disclosure.js";
import { profileFor, type Access } from "../../src/modules/datasets/engine.js";
import { runQueryAgent, type QueryContext } from "../../src/modules/datasets/query-agent.js";
import { candidates, everyExample, listings, open, sales } from "./examples.js";
import { courses, members, scenarios, stock, TODAY, workshops } from "./scenarios.js";

/** Asks with these calls, and returns the answer with everything that would have left the server. */
async function ask(
  access: Access,
  request: string,
  calls: Record<string, unknown>[],
  more: Partial<QueryContext> = {},
) {
  const sent: string[] = [];
  const model: AgentModel = ({ instructions, task, tools, steps }) => {
    sent.push(JSON.stringify({ instructions, task, tools, steps }));
    const input = calls[Math.min(sent.length, calls.length) - 1];
    return Promise.resolve({
      calls: [
        input
          ? { tool: "plan_query", input }
          : { tool: "decline", input: { reason: "not_available" } },
      ],
    });
  };
  const context = { access, today: TODAY, timeZone: "Africa/Cairo", ...more };
  const { answer } = await runQueryAgent(model, request, context);
  return { answer, sent: sent.join("\n"), turns: sent.length };
}
const count = [{ as: "n", op: "count" }];
const counted = (field: string, value: unknown, op = "equals") => ({
  kind: "summary",
  where: [{ field, op, [op === "in" ? "values" : "value"]: value }],
  measures: count,
});
const figure = (value: string) => ({
  kind: "answer",
  result: { groups: [{ figures: { n: { value } } }] },
});

describe("by default", () => {
  it.each(
    [...everyExample, workshops, courses, stock, members].map(
      (table) => [table.id, table] as const,
    ),
  )("sends no value of %s", async (_id, table) => {
    const { sent } = await ask(open(table), "?", []);
    const { fields } = (JSON.parse(sent) as { task: { table: { fields: object[] } } }).task.table;
    const text = JSON.stringify(fields.map((field) => ({ ...field, name: "", currencies: [] })));
    // Dates are written in one way and texts in many, so both are looked for in what is sent.
    for (const cell of table.rows.flat()) {
      if (typeof cell === "string" && cell.trim().length > 3 && !["true", "false"].includes(cell))
        expect(text).not.toContain(cell.trim());
    }
    expect(text).not.toMatch(/"values"|"range"|\d{4}/);
  });

  it("sends values and days only of fields that are classified as public", async () => {
    const access = open(sales, { Region: "public", Rep: "internal", "Closed on": "public" });
    const { sent } = await ask(access, "?", []);
    expect(sent).toContain("North");
    expect(sent).toContain('"range":{"from":"2025-12-30"');
    expect(sent).not.toMatch(/Karim|Mona|Lina|Omar/);
  });

  it("a classification gives no access to a field", async () => {
    const access: Access = {
      ...open(candidates),
      policy: {
        tenantId: "t1",
        datasetId: "candidates",
        grants: [{ to: { role: "lead" }, fields: { Stage: "read" }, rows: "all" }],
        fieldClasses: { Recruiter: "public", Stage: "public" },
      },
    };
    const { sent } = await ask(access, "?", []);
    expect(sent).toContain("Interview");
    expect(sent).not.toMatch(/Recruiter|u-ben/);
  });

  it("withholds contact details also if they were classified as public by mistake", async () => {
    // Often enough to count as a category, whose values a public field would share.
    const repeated = { ...members, rows: [1, 2, 3, 4].flatMap(() => members.rows) };
    const contact = profileFor(open(repeated)).fields.find(({ name }) => name === "Contact");
    expect(contact?.values).toContain("omar@example.com");
    const { sent } = await ask(
      open(repeated, { Contact: "public", Membership: "public" }),
      "?",
      [],
    );
    expect(sent).toContain("Gold");
    expect(sent).not.toMatch(/example\.com|0100/);
  });
});

describe("contact details in what the person says", () => {
  it("are replaced before they are sent, and still work", async () => {
    const { answer, sent } = await ask(
      open(members),
      "Payments of omar@example.com and 01000000001?",
      [counted("Contact", ["known-value-1", "known-value-2"], "in")],
    );
    expect(sent).not.toMatch(/omar|0100/);
    expect(answer).toMatchObject(figure("3"));
  });

  it("are replaced in earlier messages and in what the model is told about its mistakes", async () => {
    const access = open(members, { Membership: "public" });
    const wrong = counted("Membership", "known-value-1");
    const { sent, turns } = await ask(access, "and now?", [wrong, wrong], {
      earlier: [{ from: "person", text: "I mean omar@example.com" }],
    });
    expect(turns).toBe(2);
    expect(sent).toContain("value_not_found");
    expect(sent).not.toContain("omar");
  });

  it("are put back in a question to the person", async () => {
    const model: AgentModel = () =>
      Promise.resolve({
        calls: [
          {
            tool: "ask_question",
            input: { question: "known-value-1?", choices: ["known-value-9"] },
          },
        ],
      });
    const { answer } = await runQueryAgent(model, "omar@example.com", {
      access: open(members),
      today: TODAY,
      timeZone: "Africa/Cairo",
    });
    expect(answer).toEqual({
      kind: "question",
      question: "omar@example.com?",
      choices: ["known-value-9"],
    });
  });

  it("are recognized without taking days, amounts and names for them", () => {
    const { hideContacts } = createVeil();
    for (const text of [
      "a.b+c@mail.example.org",
      "+20 100 000 0001",
      "01000000001",
      "٠١٠٠٠٠٠٠٠٠١",
      "0020-100-000-0001",
      "29901011234567",
    ]) {
      expect(hideContacts(`x ${text} y`), text).toMatch(/^x known-value-\d+ y$/);
    }
    for (const text of [
      "2026-01-31",
      "01/02/2026",
      "01-02-2026",
      "12,345,678,901,234.56",
      "5000000",
      "Karim",
      "3 rooms",
      "1500 2000 3000",
      "@ 5",
    ]) {
      expect(hideContacts(text), text).toBe(text);
    }
  });
});

describe("values that the model has not seen", () => {
  const property = open(listings, { المنطقة: "internal" });

  it("are found by the word of the person, exactly or by its sound", async () => {
    for (const said of ["المعادي", "Maadi", "el ma3ady"]) {
      const { answer, sent, turns } = await ask(property, said, [counted("المنطقة", said)]);
      expect(answer, said).toMatchObject(figure("3"));
      expect(turns).toBe(1);
      if (said !== "المعادي") {
        expect(sent).not.toContain("المعادي");
        expect(answer).toMatchObject({
          limitations: ["only_records_you_may_see", "value_matched_by_sound"],
        });
      }
    }
  });

  it("are offered to the person, and not to the model, if none fits", async () => {
    const call = counted("المنطقة", "Cairo");
    const { answer, sent, turns } = await ask(property, "Cairo", [call]);
    const choices = ["الزمالك", "المعادي"];
    expect(answer).toEqual({ kind: "value_question", field: "المنطقة", said: "Cairo", choices });
    expect(turns).toBe(1);
    expect(sent).not.toMatch(/الزمالك|المعادي/);

    const chosen = [{ field: "المنطقة", said: "Cairo", value: "المعادي" }];
    const again = await ask(property, "Cairo", [call], { chosen });
    expect(again.answer).toMatchObject(figure("3"));
    expect(again.sent).not.toContain("المعادي");
  });

  it("accepts no choice that is not a value of this person", async () => {
    const chosen = [{ field: "المنطقة", said: "Cairo", value: "Somewhere" }];
    const { answer } = await ask(property, "Cairo", [counted("المنطقة", "Cairo")], { chosen });
    expect(answer.kind).toBe("value_question");
  });

  it("are never matched by sound if they are personal, which is the default", async () => {
    const { answer } = await ask(open(listings), "Maadi", [counted("المنطقة", "Maadi")]);
    expect(answer.kind).toBe("value_question");
  });

  it("offers only values in records that the person may see", async () => {
    const access: Access = {
      ...property,
      policy: {
        ...property.policy,
        grants: [
          {
            to: { role: "lead" },
            fields: { المنطقة: "read" },
            rows: [{ field: "المنطقة", isOneOf: ["المعادي"] }],
          },
        ],
      },
    };
    const { answer } = await ask(access, "Zamalek", [counted("المنطقة", "Zamalek")]);
    expect(answer).toMatchObject({ kind: "value_question", choices: ["المعادي"] });
  });

  it("are hidden in the previous plan and put back in the next one", async () => {
    const scenario = scenarios.find(({ name }) => name === "hidden-previous-value");
    if (!scenario?.previousPlan) throw new Error("no scenario");
    const { access, previousPlan, right } = scenario;
    const { answer, sent } = await ask(access, "the same for last month", [right.input], {
      previousPlan,
    });
    expect(sent).toContain("known-value-1");
    expect(sent).not.toContain("Karim");
    expect(answer).toMatchObject({ plan: { where: [{ value: "Karim" }, {}] } });
  });
});

describe("names in two scripts", () => {
  it.each([
    ["الزمالك", "Zamalek"],
    ["المعادي", "Maadi"],
    ["المعادي", "el-ma3adi"],
    ["كريم", "Karim"],
    ["محمود", "Mahmoud"],
    ["مدينة نصر", "madinet nasr"],
  ])("%s is %s", (arabic, latin) => {
    expect(soundsAlike(arabic, latin)).toBe(latin !== "Mahmoud");
    expect(soundsAlike(latin, arabic)).toBe(latin !== "Mahmoud");
  });

  it.each([
    ["منى", "Mina"],
    ["منى", "Mona"],
    ["مينا", "Mona"],
    ["محمد", "Mahmoud"],
    ["كريم", "Karam"],
    ["كريم", "Karima"],
    ["Karim", "Kareem"],
    ["", "a"],
  ])("%s is not taken for %s", (one, other) => {
    expect(soundsAlike(one, other)).toBe(false);
  });

  it("takes no long time for hostile texts", () => {
    const started = performance.now();
    expect(soundsAlike("ا".repeat(50_000), "a".repeat(50_000))).toBe(true);
    expect(soundsAlike("عا".repeat(30), `${"ae".repeat(29)}b`)).toBe(false);
    createVeil().hideContacts("0 ".repeat(50_000) + "a.".repeat(50_000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
