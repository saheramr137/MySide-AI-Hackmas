import { describe, expect, it } from "vitest";
import type { Cell, Dataset } from "../../src/modules/datasets/dataset.js";
import type { Access } from "../../src/modules/datasets/engine.js";
import type { QueryContext } from "../../src/modules/datasets/query-agent.js";
import { askWith } from "./asking.js";
import { open } from "./examples.js";

/*
 * By what an answer is divided. All numbers of a wrong division are right, so nobody sees that it is wrong: the model has to give its reason, and the
 * code compares it with the person's words. The tables are made up and from unrelated kinds of work. Each plan is one that a model could propose.
 */

/** Twelve records, so that what repeats is a category. */
function tableOf(id: string, columns: Record<string, readonly Cell[]>): Access {
  const names = Object.keys(columns);
  const dataset: Dataset = {
    ...{ id, tenantId: "t1", version: 1, columns: names },
    rows: Array.from({ length: 12 }, (_, index) =>
      names.map((name) => columns[name]?.[index % (columns[name]?.length ?? 1)] ?? null),
    ),
  };
  return open(dataset);
}
const DAYS = ["2026-11-02", "2026-11-09", "2026-11-20", "2026-12-04"];

const shop = tableOf("shop", {
  "Order Date": DAYS,
  "Sales Channel": ["Store", "App", "Website"],
  Category: ["Lamps", "Chairs"],
  "Payment Method": ["Cash", "Card"],
  City: ["Cairo", "Giza", "Tanta"],
  "Net Sales (EGP)": ["EGP 100", "EGP 250", "EGP 175"],
  "Profit (EGP)": ["EGP 20", "EGP 70", "EGP 35"],
});
const clinic = tableOf("clinic", {
  Seen: DAYS,
  Department: ["Eye", "Heart", "Bones"],
  Insurer: ["Nile", "Delta"],
  Nurse: ["Mona", "Huda", "Sami"],
  "Fee (EGP)": ["EGP 300", "EGP 450"],
});
const garden = tableOf("garden", {
  يوم: DAYS,
  المشتل: ["الشرقي", "الغربي", "البحري"],
  المحصول: ["نعناع", "ريحان"],
  الوزن: ["EGP 5", "EGP 9", "EGP 12"],
});
const theatre = tableOf("theatre", {
  Evening: DAYS,
  Hall: ["Big", "Small", "Garden"],
  Visitors: [120, 80, 95, 60, 150],
});
const fleet = tableOf("fleet", {
  Driver: ["Sami", "Yasser", "Huda"],
  "Vehicle type": ["Van", "Truck"],
  "Route type": ["City", "Desert"],
  "Fuel (EGP)": ["EGP 210", "EGP 400"],
});

/** What the model says about a division. */
const by = (field: string, said?: string, names?: readonly string[], more: object = {}) => ({
  ...{ field, ...more },
  ...(said !== undefined && { said }),
  ...(names && { names }),
});
const AMOUNTS: Readonly<Record<string, string>> = {
  ...{ shop: "Profit (EGP)", clinic: "Fee (EGP)", garden: "الوزن", fleet: "Fuel (EGP)" },
  theatre: "Visitors",
};
const plan = ({ dataset }: Access, ...groupBy: object[]) => ({
  kind: "summary",
  groupBy,
  measures: [{ as: "amount", op: "sum", field: AMOUNTS[dataset.id], asked: "whole" }],
  sort: [{ by: "amount", direction: "desc" }],
});
const spoken = (...unsure: string[]) => ({ heard: { unsure } });
type Got = Awaited<ReturnType<typeof askWith>>;
const groupsOf = ({ answer }: Got) =>
  answer.kind === "answer" && answer.plan.kind === "summary"
    ? answer.plan.groupBy.map(({ field }) => field)
    : `no answer, but ${answer.kind}`;
const questionOf = ({ answer }: Got) => {
  if (answer.kind !== "question") throw new Error(`no question, but ${answer.kind}`);
  return {
    question: answer.question.replace(/[\u2068\u2069]/g, ""),
    choices: answer.choices.map((one) => one.replace(/[\u2068\u2069]/g, "")),
  };
};

/** What a service for speech made of a clear question: words run together, letters of another alphabet, an end that is missing. */
const MISHEARD =
  "و از اعرف اجمالي الارباح خلالشهر نوفمبر 2026 و قسمهم حسب كل قناطبیع و رتبهم من الاعلي ربحا للاقاد";
const CHANNEL = ["sales channel", "channel", "قناة بيع", "قناة البيع"];
const CATEGORY = ["category", "فئة", "تصنيف"];

describe("words that were misheard", () => {
  it.each([
    ["with a reason that does not fit", by("Category", "كل قناطبیع", CATEGORY)],
    ["with a reason that nobody has said", by("Category", "كل فئة", CATEGORY)],
    ["without a reason", by("Category")],
    ["with an empty one", by("Category", "", [])],
    ["with the name of another column", by("Category", "كل قناطبیع", CHANNEL)],
    ["with a word of their own that the service doubts", by("Category", "قناطبیع", ["قناطبيع"])],
  ])("never divide by something else: %s", async (_, division) => {
    const got = await askWith(MISHEARD, plan(shop, division), {
      ...{ access: shop, ...spoken("قناطبيع") },
    });
    const { question, choices } = questionOf(got);
    expect(question).toMatch(/تحب أقسّم النتيجة حسب إيه؟$/);
    expect(choices).toContain("حسب Sales Channel");
    // The person is asked at once. A model cannot know better what a machine has misheard.
    expect({ calls: got.calls, told: got.told }).toEqual({ calls: 1, told: [] });
  });

  it.each([
    ["without a reason", by("Category")],
    ["with one that does not fit", by("Category", "كل قناطبیع", CATEGORY)],
  ])("nor if the same text was pasted, %s", async (_, division) => {
    const got = await askWith(MISHEARD, plan(shop, division), { access: shop });
    expect(questionOf(got).choices).toContain("حسب Sales Channel");
    expect({ calls: got.calls, told: got.told }).toEqual({
      ...{ calls: 2, told: ["division_not_stated"] },
    });
  });

  it("find their column if they sound like its name, and the person is told", async () => {
    const right = plan(shop, by("Sales Channel", "كل قناطبیع", CHANNEL));
    for (const more of [spoken(), spoken("قناطبيع"), {}]) {
      const got = await askWith(MISHEARD, right, { access: shop, ...more });
      expect(groupsOf(got)).toEqual(["Sales Channel"]);
      expect(got.calls).toBe(1);
      expect(got.answer.kind === "answer" && got.answer.understood).toEqual([
        { said: "كل قناطبیع", field: "Sales Channel" },
      ]);
    }
  });

  it("can be put right by the model once, if they were typed", async () => {
    const wrong = plan(shop, by("Category", "كل قناطبیع", CATEGORY));
    const right = plan(shop, by("Sales Channel", "كل قناطبیع", CHANNEL));
    const got = await askWith(MISHEARD, [wrong, right], { access: shop });
    expect({ groups: groupsOf(got), calls: got.calls }).toEqual({
      ...{ groups: ["Sales Channel"], calls: 2 },
    });
  });

  it("offer first what sounds like them, then what the model thinks of", async () => {
    const text = "total profit for each sails shannel";
    const wrong = {
      ...by("Category", "sails shannel", ["category"]),
      orElse: ["Payment Method", "Nobody's column"],
    };
    const got = await askWith(text, plan(shop, wrong), { access: shop, ...spoken() });
    const { question, choices } = questionOf(got);
    expect(question).toBe(
      "I'm not sure what “sails shannel” means here. What should I split the result by?",
    );
    expect(choices.slice(0, 3)).toEqual(["By Sales Channel", "By Payment Method", "By Category"]);
  });

  it.each<[string, Access, string, object, string]>([
    ["كام إجمالي المصاريف لكل قصم", clinic, "لكل قصم", by("Insurer"), "Department"],
    ["total fees per de bart men", clinic, "de bart men", by("Nurse"), "Department"],
    ["الوزن لكل مشتاع", garden, "لكل مشتاع", by("المحصول"), "المشتل"],
    ["fuel by each dry fur", fleet, "dry fur", by("Vehicle type"), "Driver"],
  ])("are asked about in other kinds of work too: %s", async (text, access, said, one, right) => {
    const wrong = plan(access, { ...one, said, names: ["something else", "حاجة تانية"] });
    const got = await askWith(text, wrong, { access, ...spoken() });
    expect(questionOf(got).choices.join()).toContain(right);
    expect(got.calls).toBe(1);
  });

  it("are not passed over: a division that the plan leaves out is asked for", async () => {
    const without = { ...plan(shop), groupBy: undefined, sort: [] };
    for (const [more, calls] of [
      [spoken(), 1],
      [{}, 2],
    ] as const) {
      const got = await askWith(MISHEARD, without, { access: shop, ...more });
      expect(questionOf(got).question).toBe("تحب أقسّم النتيجة حسب إيه؟");
      expect(got.calls).toBe(calls);
    }
  });
});

describe("the answer to that question", () => {
  const earlier: QueryContext["earlier"] = [
    { from: "person", text: MISHEARD, heard: { unsure: ["قناطبيع"] } },
    { from: "you", text: "مش متأكد تقصد إيه بـ «قناطبيع». تحب أقسّم النتيجة حسب إيه؟" },
  ];

  it.each([
    ["حسب \u2068Sales Channel\u2069", by("Sales Channel", "Sales Channel", ["sales channel"])],
    // The model can still quote what was misheard. What they answered counts.
    ["حسب \u2068Sales Channel\u2069", by("Sales Channel", "قناطبیع", ["sales channel"])],
    ["قناة البيع", by("Sales Channel", "قناة البيع", CHANNEL)],
    ["طريقة الدفع", by("Payment Method", "طريقة الدفع", ["payment method", "طريقة الدفع"])],
  ])("settles it: %s", async (text, division) => {
    const got = await askWith(text, plan(shop, division), { access: shop, earlier });
    expect(groupsOf(got)).toEqual([division.field]);
    expect({ calls: got.calls, told: got.told }).toEqual({ calls: 1, told: [] });
  });

  it("is no reason for another column", async () => {
    const other = plan(shop, by("Category", "قناطبیع", CATEGORY));
    const got = await askWith("حسب Sales Channel", other, { access: shop, earlier });
    expect(got.answer.kind).toBe("question");
  });
});

describe("a clear question is answered at once, also if it was spoken", () => {
  const cases: [string, Access, object][] = [
    [
      "عايز أعرف إجمالي الأرباح خلال شهر نوفمبر 2026، وقسمهم حسب كل قناة بيع ورتبهم من الأعلى ربحًا للأقل.",
      ...([shop, by("Sales Channel", "كل قناة بيع", CHANNEL)] as const),
    ],
    ["إجمالي الأرباح لكل مدينة", shop, by("City", "لكل مدينة", ["city", "مدينة"])],
    ["Total profit by sales channel", shop, by("Sales Channel", "sales channel", ["channel"])],
    ["Total profit by channel", shop, by("Sales Channel", "by channel", ["sales channel"])],
    ["Total profit by category", shop, by("Category")],
    ["egmaly el arba7 le kol madina", shop, by("City", "le kol madina", ["city", "مدينة"])],
    ["مين أكتر ممرضة دخّلت فلوس؟", clinic, by("Nurse", "مين أكتر ممرضة", ["nurse", "ممرضة"])],
    ["Who brought in the most fees?", clinic, by("Nurse", "Who", ["nurse"])],
    ["Which specialty earns the most?", clinic, by("Department", "specialty", ["specialty"])],
    ["كام الإيراد من كل شركة تأمين؟", clinic, by("Insurer", "كل شركة تأمين", ["شركة التأمين"])],
    ["How much does each nursery weigh in?", garden, by("المشتل", "nursery", ["nursery"])],
    ["الوزن في كل مشتل", garden, by("المشتل")],
    ["fuel per kind of vehicle", fleet, by("Vehicle type", "kind of vehicle", ["vehicle"])],
    ["البنزين لكل سواق", fleet, by("Driver", "لكل سواق", ["driver", "سائق", "سواق"])],
    ["Fuel for Sami and Huda, by driver", fleet, by("Driver", "driver", ["driver"])],
  ];
  it.each(cases)("%s", async (text, access, division) => {
    for (const more of [{}, spoken()]) {
      const got = await askWith(text, plan(access, division), { access, ...more });
      expect({ kind: got.answer.kind, calls: got.calls, told: got.told }).toEqual({
        ...{ kind: "answer", calls: 1, told: [] },
      });
      expect(got.answer.kind === "answer" && got.answer.understood).toEqual([]);
    }
  });

  it.each<[string, Access, object]>([
    ["Profit month by month", shop, by("Order Date", "month by month", [], { bucket: "month" })],
    ["الأرباح شهريًا", shop, by("Order Date", "شهريًا", ["شهر"], { bucket: "month" })],
    ["How did fees go over time?", clinic, by("Seen", "over time", [], { bucket: "month" })],
    ["el fees kol shahr", clinic, by("Seen", "kol shahr", ["month"], { bucket: "month" })],
    ["Profit in November and December 2026", shop, by("Order Date", "November", [])],
  ])("also by time: %s", async (text, access, division) => {
    const months = { ...plan(access, { bucket: "month", ...division }), sort: [] };
    const got = await askWith(text, months, { access, ...spoken() });
    expect({ kind: got.answer.kind, calls: got.calls }).toEqual({ kind: "answer", calls: 1 });
  });

  it("by two things, each with its own reason", async () => {
    const text = "الأرباح لكل قناة وكل مدينة";
    const channel = by("Sales Channel", "لكل قناة", CHANNEL);
    const both = plan(shop, channel, by("City", "كل مدينة", ["مدينة"]));
    expect(groupsOf(await askWith(text, both, { access: shop, ...spoken() }))).toEqual([
      ...["Sales Channel", "City"],
    ]);
    const oneWrong = plan(shop, channel, by("Category", "كل مدينة", CATEGORY));
    expect(
      questionOf(await askWith(text, oneWrong, { access: shop, ...spoken() })).choices,
    ).toContain("حسب City");
  });

  it("without a division where nobody asks for one", async () => {
    for (const [text, access] of [
      ["إجمالي الأرباح كام؟", shop],
      ["How much fuel did the Cairo group use?", fleet],
      ["كام إيراد قسم العيون على مدار السنة؟", clinic],
      ["What is the total profit by the end of November?", shop],
    ] as const) {
      const total = { ...plan(access), groupBy: undefined, sort: [] };
      const got = await askWith(text, total, { access, ...spoken() });
      expect({ text, kind: got.answer.kind, calls: got.calls }).toEqual({
        ...{ text, kind: "answer", calls: 1 },
      });
    }
  });
});

describe("what is added up", () => {
  const total = (access: Access) => ({ ...plan(access), groupBy: undefined, sort: [] });
  const compared = (access: Access, field: string, more: object = {}) => ({
    ...{ ...total(access), ...more },
    compare: {
      field,
      current: { from: "2026-12-01", to: "2026-12-31" },
      previous: { from: "2026-11-01", to: "2026-11-30" },
    },
  });

  it.each([
    ["How many visitors came in December compared with November?", "visitors", theatre, "Evening"],
    ["جالنا كام زائر في ديسمبر ٢٠٢٦ مقارنة بنوفمبر ٢٠٢٦؟", "زائر", theatre, "Evening"],
    ["How much profit was there in December compared with November?", "profit", shop, "Order Date"],
    ["How much was the fee in December compared with November?", "fee", clinic, "Seen"],
  ])("is no division by itself: %s", async (text, said, access, day) => {
    const field = AMOUNTS[access.dataset.id] ?? "";
    const division = [by(field, said, [said])];
    const sort = [{ by: field, direction: "desc" }];
    const got = await askWith(text, compared(access, day, { groupBy: division, sort }), { access });
    expect({ told: got.told, calls: got.calls }).toEqual({ told: [], calls: 1 });
    expect(groupsOf(got)).toEqual([]);
    const plain = await askWith(text, compared(access, day), { access });
    expect(got.answer).toEqual(plain.answer);
  });

  it("does not take the place of a division that the person asks for", async () => {
    const wrong = plan(theatre, by("Visitors", "visitors", ["visitors"], { orElse: ["Hall"] }));
    const right = plan(theatre, by("Hall", "hall", ["hall"]));
    const text = "Total visitors by hall";
    const got = await askWith(text, [wrong, right], { access: theatre });
    expect(got.told).toEqual(["division_not_stated"]);
    expect(groupsOf(got)).toEqual(["Hall"]);
    // If the model does not find it, the person is asked, and is not offered the same amount.
    const { choices } = questionOf(await askWith(text, wrong, { access: theatre }));
    expect(choices.slice(0, 1)).toEqual(["By Hall"]);
    expect(choices.join()).not.toContain("Visitors");
  });

  it("can be one where records are counted", async () => {
    const counted = {
      ...{ kind: "summary", measures: [{ as: "evenings", op: "count" }] },
      groupBy: [by("Visitors", "visitors", ["visitors"])],
    };
    const text = "How many evenings are there by number of visitors?";
    expect(groupsOf(await askWith(text, counted, { access: theatre }))).toEqual(["Visitors"]);
  });
});

describe("a word that fits several columns", () => {
  it.each([
    ["Fuel by type", by("Vehicle type", "type", ["vehicle type"]), "By Route type"],
    ["البنزين لكل type", by("Route type", "type", ["route type"]), "حسب Vehicle type"],
  ])("is for the person to settle: %s", async (text, division, other) => {
    const got = await askWith(text, plan(fleet, division), { access: fleet, ...spoken() });
    const { choices } = questionOf(got);
    expect(choices.slice(0, 2).join()).toContain("Vehicle type");
    expect(choices.slice(0, 2).join()).toContain("Route type");
    expect(choices).toContain(other);
  });

  it("is clear if they say the whole name", async () => {
    const route = plan(fleet, by("Route type", "route type", ["route type"]));
    expect(groupsOf(await askWith("Fuel by route type", route, { access: fleet }))).toEqual([
      "Route type",
    ]);
    const vehicle = plan(fleet, by("Vehicle type", "route type", ["vehicle type"]));
    expect((await askWith("Fuel by route type", vehicle, { access: fleet })).answer.kind).toBe(
      "question",
    );
  });
});

describe("going on from an answer", () => {
  const shown = async () => {
    const byChannel = plan(shop, by("Sales Channel", "by channel", CHANNEL));
    const { answer } = await askWith("Total profit by channel", byChannel, { access: shop });
    if (answer.kind !== "answer") throw new Error(answer.kind);
    return answer.plan;
  };

  it("keeps its division without a new reason", async () => {
    const previousPlan = await shown();
    for (const [text, said] of [
      ["طب والشهر اللي بعده بنفس الشروط؟", ""],
      ["طب والشهر اللي بعده بنفس الشروط؟", "بنفس الشروط"],
      ["Only the top two", undefined],
    ] as const) {
      const got = await askWith(text, plan(shop, by("Sales Channel", said)), {
        ...{ access: shop, previousPlan, ...spoken() },
      });
      expect({ kind: got.answer.kind, calls: got.calls }).toEqual({ kind: "answer", calls: 1 });
    }
  });

  it("needs one for another division, and does not fall back to the old one", async () => {
    const previousPlan = await shown();
    const more = { access: shop, previousPlan, ...spoken() };
    const city = plan(shop, by("City", "المدينة", ["city", "مدينة"]));
    expect(groupsOf(await askWith("طب قسمهم حسب المدينة", city, more))).toEqual(["City"]);
    const misheard = "طب قسمهم حسب المدقيقة";
    for (const division of [by("Category", "المدقيقة", CATEGORY), by("Sales Channel", "")]) {
      const got = await askWith(misheard, plan(shop, division), more);
      expect(got.answer.kind).toBe("question");
    }
  });
});

describe("what leaves the server", () => {
  it("says that a question was spoken, which words are doubtful, and no value of the table", async () => {
    const got = await askWith(MISHEARD, plan(shop, by("Category")), {
      ...{ access: shop, ...spoken("قناطبيع") },
    });
    const task = JSON.parse(got.heard) as { task: { conversation: object[] } };
    expect(task.task.conversation).toEqual([
      { from: "person", text: MISHEARD, spoken: true, unsure: ["قناطبيع"] },
    ]);
    expect(got.heard).not.toMatch(/Lamps|Website|Giza/);
  });

  it("tells the model about a reason without repeating the person's words", async () => {
    const secret = "total profit per Zamalek-secret";
    const got = await askWith(secret, plan(shop, by("City", "Zamalek-secret", ["city"])), {
      access: shop,
    });
    expect(got.told).toEqual(["division_not_stated"]);
    expect(got.heard.split("Zamalek-secret")).toHaveLength(3);
  });
});
