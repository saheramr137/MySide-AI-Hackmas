import type { DatasetAnswer } from "@myside/contracts";
import type { SpokenOptions } from "../../src/modules/speech/spoken-summary.js";
import { by, currencies, figure, months, nothing, records, summary } from "./answers.js";

/*
 * For listening to later, when a voice is connected: made-up answers from six kinds of work, the exact text in both
 * languages, and what somebody who only listens must be able to repeat. A voice passes an item only if every fact is heard.
 */

export interface ListeningItem {
  name: string;
  domain: "marketing" | "real estate" | "recruitment" | "accounting" | "sales" | "software";
  answer: DatasetAnswer;
  order?: SpokenOptions["order"];
  text: { en: string; "ar-EG": string };
  /** What has to be heard, in any words. */
  facts: string[];
}

export const listeningSet: ListeningItem[] = [
  {
    name: "cost-per-lead",
    domain: "marketing",
    answer: summary({
      by: by("Channel"),
      calculations: { cost: ["total_divided_by_total", "Spend (EGP)", "Leads"] },
      groups: [
        ["Search", { cost: { ...figure("100.021875", "EGP"), rounded: true } }],
        ["Social", { cost: figure("120.03", "EGP") }],
        ["Print", { cost: nothing("zero_denominator") }],
      ],
      warnings: [
        { code: "zero_denominator", measure: "cost" },
        { code: "missing_values", field: "Leads", count: 1 },
      ],
    }),
    text: {
      en: "Spend divided by Leads: Search, about 100.02 Egyptian pounds; Social, 120.03 Egyptian pounds; Print, no result, because it would divide by zero. Note: 1 record has no Leads.",
      "ar-EG":
        "الـ Spend مقسوم على الـ Leads: Search، حوالي 100.02 جنيه مصري؛ Social، 120.03 جنيه مصري؛ Print، مفيش نتيجة عشان القسمة على صفر. خد بالك: فيه سجل واحد من غير الـ Leads.",
    },
    facts: [
      "Search about 100.02 pounds",
      "Social 120.03 pounds",
      "Print has no result",
      "1 record without leads",
    ],
  },
  {
    name: "price-by-area",
    domain: "real estate",
    answer: summary({
      by: by("المنطقة"),
      calculations: { total: ["sum", "Asking price"] },
      groups: [
        ["المعادي", { total: figure("9750000", "EGP") }],
        ["الزمالك", { total: currencies(["USD", "210000"], ["EGP", "12750000"]) }],
      ],
      warnings: [{ code: "mixed_currency", measure: "total" }],
    }),
    text: {
      en: "Total Asking price: المعادي, 9.75 million Egyptian pounds; الزمالك, 210,000 US dollars and 12.75 million Egyptian pounds, not added together.",
      "ar-EG":
        "إجمالي الـ Asking price: المعادي، 9.75 مليون جنيه مصري؛ الزمالك، 210,000 دولار أمريكي و12.75 مليون جنيه مصري، من غير ما يتجمعوا على بعض.",
    },
    facts: [
      "Maadi 9.75 million pounds",
      "Zamalek 210,000 dollars and 12.75 million pounds, not added",
    ],
  },
  {
    name: "salary-by-team",
    domain: "recruitment",
    answer: summary({
      by: by("Team"),
      calculations: { salary: ["sum_divided_by_count", "Expected salary (EGP)"] },
      groups: [
        ["Data", { salary: figure("23000", "EGP") }],
        ["Design", { salary: nothing("withheld") }],
        ["Legal", { salary: nothing("withheld") }],
      ],
      warnings: [{ code: "groups_withheld", measure: "salary", count: 2 }],
    }),
    text: {
      en: "Average Expected salary: Data, 23,000 Egyptian pounds. 2 groups are withheld, to protect single records.",
      "ar-EG":
        "متوسط الـ Expected salary: Data، 23,000 جنيه مصري. وفيه مجموعتين قيمتها محجوبة، لحماية بيانات السجلات الفردية.",
    },
    facts: ["Data 23,000 pounds on average", "2 groups are withheld"],
  },
  {
    name: "overdue-invoices",
    domain: "accounting",
    answer: summary({
      calculations: { open: ["sum", "Open amount"] },
      groups: [["", { open: figure("-1250.1", "EUR") }]],
      types: { Due: "date", "Paid?": "boolean" },
      filters: [
        { field: "Due", op: "less_than", value: "2026-03-15" },
        { field: "Paid?", op: "equals", value: false },
      ],
      warnings: [{ code: "conflicting_values", field: "Due", count: 2 }],
    }),
    text: {
      en: "Total Open amount where Due is before 15 March 2026 and Paid is no is minus 1,250.10 euros. Note: 2 records have a value for Due that can't be read and wasn't used.",
      "ar-EG":
        "إجمالي الـ Open amount للسجلات اللي فيها الـ Due قبل 15 مارس 2026 والـ Paid لأ: سالب 1,250.10 يورو. خد بالك: فيه سجلين قيمة الـ Due فيها مش مقروءة وماتحسبتش.",
    },
    facts: [
      "minus 1,250.10 euros",
      "due before 15 March 2026",
      "not paid",
      "2 records with an unreadable day",
    ],
  },
  {
    name: "sales-down",
    domain: "sales",
    answer: summary({
      calculations: { total: ["sum", "Deal value (USD)"] },
      periods: months,
      groups: [
        [
          "",
          {
            total: {
              current: figure("2400", "USD"),
              previous: figure("3600", "USD"),
              change: { value: "-1200", unit: "USD" },
              changePercent: { value: "-33.333333", unit: "%", rounded: true },
            },
          },
        ],
      ],
      limitations: ["current_period_unfinished"],
    }),
    text: {
      en: "Total Deal value was 2,400 US dollars in November 2026, down 1,200 US dollars, or about 33.33 percent, from 3,600 US dollars in October 2026. Note: the later period isn't over yet.",
      "ar-EG":
        "إجمالي الـ Deal value كان 2,400 دولار أمريكي في نوفمبر 2026، بانخفاض 1,200 دولار أمريكي، يعني حوالي 33.33 في المية، مقارنة بـ 3,600 دولار أمريكي في أكتوبر 2026. خد بالك: الفترة الأحدث لسه مخلصتش.",
    },
    facts: [
      "2,400 dollars in November",
      "down 1,200 or about a third (33.33 percent)",
      "3,600 in October",
      "November is not over",
    ],
  },
  {
    name: "biggest-drop",
    domain: "sales",
    order: { measure: "total", direction: "asc", of: "change" },
    answer: summary({
      by: by("Rep"),
      calculations: { total: ["sum", "Deal value (USD)"] },
      periods: months,
      total: 3,
      groups: [
        [
          "Karim",
          {
            total: {
              current: figure("200", "USD"),
              previous: figure("400", "USD"),
              change: { value: "-200", unit: "USD" },
              changePercent: { value: "-50", unit: "%" },
            },
          },
        ],
      ],
      warnings: [{ code: "result_shortened", count: 2 }],
    }),
    text: {
      en: "Of the groups with a value, Karim has the biggest drop in total Deal value, November 2026 compared with October 2026: 200 US dollars, down 200 US dollars, or 50 percent, from 400 US dollars. There are 3 groups in all.",
      "ar-EG":
        "من المجموعات اللي ليها قيمة، أكبر نقص في إجمالي الـ Deal value عند Karim، نوفمبر 2026 مقارنة بـ أكتوبر 2026: 200 دولار أمريكي، بانخفاض 200 دولار أمريكي، يعني 50 في المية، مقارنة بـ 400 دولار أمريكي قبل كده. فيه 3 مجموعات في المجموع.",
    },
    facts: ["Karim fell the most", "200 dollars, down 200 or 50 percent from 400"],
  },
  {
    name: "open-issues",
    domain: "software",
    answer: summary({
      by: by("Component"),
      calculations: { issues: ["count_of_records"] },
      types: { Closed: "date" },
      filters: [{ field: "Closed", op: "is_missing" }],
      groups: [
        ["web", { issues: figure("12") }],
        ["api", { issues: figure("7") }],
        ["mobile", { issues: figure("3") }],
        ["docs", { issues: figure("1") }],
        [null, { issues: figure("2") }],
      ],
    }),
    text: {
      en: "web has the highest number of records where Closed is missing, at 12, and docs the lowest, at 1. There are 5 groups in all.",
      "ar-EG":
        "أعلى رقم في عدد السجلات اللي فيها الـ Closed فاضي عند web: 12، وأقل رقم عند docs: 1. فيه 5 مجموعات في المجموع.",
    },
    facts: [
      "web has the most, 12",
      "docs has the fewest, 1",
      "only those without a closing day",
      "5 groups",
    ],
  },
  {
    name: "completion-points",
    domain: "software",
    answer: summary({
      calculations: { rate: ["sum_divided_by_count", "Coverage"] },
      periods: months,
      groups: [
        [
          "",
          {
            rate: {
              current: figure("82.5", "%"),
              previous: figure("80", "%"),
              change: { value: "2.5", unit: "%" },
              changePercent: { value: "3.125", unit: "%" },
            },
          },
        ],
      ],
      warnings: [{ code: "average_of_percentages", measure: "rate" }],
    }),
    text: {
      en: "Average Coverage was 82.5 percent in November 2026, up 2.5 percentage points from 80 percent in October 2026. Note: this is an average of percentages, whatever the size of each record.",
      "ar-EG":
        "متوسط الـ Coverage كان 82.5 في المية في نوفمبر 2026، بزيادة 2.5 نقطة مئوية، مقارنة بـ 80 في المية في أكتوبر 2026. خد بالك: ده متوسط نسب، من غير حساب حجم كل سجل.",
    },
    facts: ["82.5 percent in November", "up 2.5 percentage points", "an average of percentages"],
  },
  {
    name: "listings-found",
    domain: "real estate",
    answer: records([["L-07"], ["L-11"]], 12, {
      types: { "Asking price": "money", المنطقة: "category" },
      filters: [
        { field: "المنطقة", op: "equals", value: "المعادي" },
        { field: "Asking price", op: "less_than", value: 5_000_000, currency: "EGP" },
      ],
      warnings: [{ code: "result_shortened", count: 10 }],
    }),
    text: {
      en: "I found 12 records where المنطقة is المعادي and Asking price is less than 5 million Egyptian pounds. The first ones are on the page.",
      "ar-EG":
        "لقيت 12 سجل فيها المنطقة المعادي والـ Asking price أقل من 5 ملايين جنيه مصري. أول جزء منهم على الصفحة.",
    },
    facts: ["12 records", "Maadi", "less than 5 million pounds", "only the first are on the page"],
  },
  {
    name: "nobody-hired",
    domain: "recruitment",
    answer: summary({
      calculations: { hires: ["count_of_records"] },
      types: { Stage: "category" },
      filters: [{ field: "Stage", op: "equals", value: "Hired" }],
      groups: [["", { hires: figure("0", null, 0) }]],
      warnings: [{ code: "no_records" }],
    }),
    text: {
      en: "I found no records where Stage is Hired.",
      "ar-EG": "ملقتش أي سجلات فيها الـ Stage Hired.",
    },
    facts: ["none was found", "the stage is Hired"],
  },
  {
    name: "spend-by-month",
    domain: "marketing",
    answer: summary({
      by: by("Started", "month"),
      calculations: { spend: ["sum", "Spend (EGP)"] },
      groups: [
        ["2026-10", { spend: figure("1250.10", "EGP") }],
        ["2026-11", { spend: nothing("no_values") }],
      ],
      warnings: [{ code: "missing_values", field: "Spend (EGP)", count: 3 }],
    }),
    text: {
      en: "Total Spend: October 2026, 1,250.10 Egyptian pounds; November 2026, no value. Note: 3 records have no Spend.",
      "ar-EG":
        "إجمالي الـ Spend: أكتوبر 2026، 1,250.10 جنيه مصري؛ نوفمبر 2026، مفيش قيمة. خد بالك: فيه 3 سجلات من غير الـ Spend.",
    },
    facts: [
      "October 1,250.10 pounds",
      "November has no value, which is not zero",
      "3 records without a spend",
    ],
  },
];
