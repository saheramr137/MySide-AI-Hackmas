import type {
  ConfirmImportRequest,
  DatasetDetail,
  DatasetEvidence,
  DatasetListResponse,
  DatasetQueryRequest,
  DatasetQueryResponse,
  ImportPreview,
} from "../datasets.js";

/* What the server could answer, for building pages and tests. Nothing here came from an engine or a model. */

const conversationId = "conversation-1";

export const datasetList: DatasetListResponse = {
  datasets: [
    {
      id: "example-campaigns",
      title: "Campaigns",
      version: 1,
      source: "example",
      mine: false,
      shared: true,
    },
  ],
  canImport: true,
  canAsk: true,
};

/** Of a server without an engine: it cannot read the records, and answers no question. */
export const datasetListWithoutAnswers: DatasetListResponse = {
  ...datasetList,
  canImport: false,
  canAsk: false,
};

export const datasetDetail: DatasetDetail = {
  id: "example-campaigns",
  title: "Campaigns",
  version: 1,
  source: "example",
  mine: false,
  shared: true,
  recordCount: 4,
  fields: [
    { name: "Channel", type: "category", unclear: null, totalsOnly: null, sharedWithAi: true },
    { name: "Cost", type: "money", unclear: null, totalsOnly: null, sharedWithAi: false },
    {
      name: "Started",
      type: "date",
      unclear: ["day_first", "month_first"],
      totalsOnly: null,
      sharedWithAi: false,
    },
    {
      name: "Salary",
      type: "number",
      unclear: null,
      totalsOnly: { by: "Channel" },
      sharedWithAi: false,
    },
  ],
};

export const datasetQuestion: DatasetQueryRequest = {
  datasetId: "example-campaigns",
  text: "Cost by month",
};
export const datasetFollowUp: DatasetQueryRequest = {
  ...datasetQuestion,
  text: "Only search",
  conversationId,
};
export const datasetChoice: DatasetQueryRequest = {
  conversationId,
  questionId: "question-1",
  choiceId: "choice-1",
};
/** One of the questions that an answer offers. */
export const datasetNextStep: DatasetQueryRequest = {
  conversationId,
  answerId: "answer-1",
  followUpId: "follow-up-1",
};

export const datasetSuggestion: DatasetQueryRequest = {
  datasetId: "example-campaigns",
  suggestionId: "suggestion-1",
};

const evidence: DatasetEvidence = {
  dataset: { id: "example-campaigns", version: 1 },
  filters: [{ field: "Channel", op: "equals", value: "Search", kept: 3, removed: 1, undecided: 0 }],
  fields: [
    { name: "Channel", type: "category", usedFor: ["filter"] },
    { name: "Cost", type: "money", usedFor: ["measure"] },
    { name: "Started", type: "date", usedFor: ["group"] },
  ],
  calculations: [{ measure: "total_cost", method: "sum", fields: ["Cost"] }],
  rows: {
    counts: "only_records_you_may_see",
    considered: 4,
    used: 3,
    excluded: { byFilters: 1, outsidePeriods: 0 },
  },
  warnings: [{ code: "missing_values", field: "Cost", count: 1 }],
};

/** By month, with a month that has no value, and one in two currencies. */
export const datasetBreakdown: DatasetQueryResponse = {
  conversationId,
  answerId: "answer-1",
  language: "en",
  displays: ["table"],
  told: [
    {
      kind: "answer",
      text: {
        en: "For \u2068Search\u2069, the total \u2068Cost\u2069: October 2026 1,250.10 EUR.",
        ar: "بالنسبة لـ \u2068Search\u2069، إجمالي \u2068Cost\u2069: أكتوبر 2026 1,250.10 يورو.",
      },
    },
    {
      kind: "note",
      text: {
        en: "1 record has no \u2068Cost\u2069 and is not counted.",
        ar: "سجل واحد من غير \u2068Cost\u2069، ومش محسوبين.",
      },
    },
  ],
  followUps: [
    {
      id: "follow-up-1",
      text: { en: "The same by \u2068Channel\u2069", ar: "نفس الحاجة حسب \u2068Channel\u2069" },
    },
  ],
  kind: "answer",
  operation: "breakdown",
  groupedBy: [{ field: "Started", bucket: "month" }],
  periods: null,
  result: {
    kind: "summary",
    groups: [
      { by: ["2026-10"], figures: { total_cost: { value: "1250.10", unit: "EUR", used: 1 } } },
      {
        by: ["2026-11"],
        figures: { total_cost: { value: null, unit: null, reason: "no_values" } },
      },
      {
        by: ["2026-12"],
        figures: {
          total_cost: {
            value: null,
            unit: null,
            reason: "mixed_currency",
            byCurrency: [
              { currency: "EUR", value: "10.5", used: 1 },
              { currency: "USD", value: "7", used: 1 },
            ],
          },
        },
      },
    ],
    total: 3,
    evidence,
  },
  limitations: ["only_records_you_may_see"],
};

export const datasetComparison: DatasetQueryResponse = {
  conversationId,
  answerId: "answer-1",
  displays: ["kpi", "table"],
  told: [
    {
      kind: "answer",
      text: {
        en: "The total \u2068Cost\u2069 is 20 EUR in November 2026, against 15 EUR in October 2026: up 5 EUR (33.3%).",
        ar: "إجمالي \u2068Cost\u2069 20 يورو في نوفمبر 2026، مقابل 15 يورو في أكتوبر 2026: زيادة 5 يورو (33.3%).",
      },
    },
  ],
  followUps: [],
  kind: "answer",
  operation: "comparison",
  groupedBy: [],
  periods: {
    current: { from: "2026-11-01", to: "2026-11-30" },
    previous: { from: "2026-10-01", to: "2026-10-31" },
  },
  result: {
    kind: "summary",
    groups: [
      {
        by: [],
        figures: {
          total_cost: {
            current: { value: "20", unit: "EUR", used: 2 },
            previous: { value: "15", unit: "EUR", used: 1 },
            change: { value: "5", unit: "EUR" },
            changePercent: { value: "33.333333", unit: "%", rounded: true },
          },
        },
      },
    ],
    total: 1,
    evidence: { ...evidence, filters: [], warnings: [] },
  },
  limitations: ["only_records_you_may_see"],
};

export const datasetRecords: DatasetQueryResponse = {
  conversationId,
  answerId: "answer-1",
  displays: ["table"],
  told: [
    {
      kind: "answer",
      text: { en: "Here are all 2 records.", ar: "دول كل السجلات، وعددهم 2." },
    },
  ],
  followUps: [],
  kind: "answer",
  operation: "list",
  groupedBy: [],
  periods: null,
  result: {
    kind: "records",
    columns: ["Channel", "Cost"],
    rows: [
      ["Search", "EUR 1,250.10"],
      ["Email", null],
    ],
    total: 2,
    evidence: { ...evidence, filters: [], calculations: [], warnings: [] },
  },
  limitations: ["only_records_you_may_see"],
};

export const datasetModelQuestion: DatasetQueryResponse = {
  conversationId,
  kind: "question",
  question: "Best by cost or by leads?",
  choices: ["Cost", "Leads"],
};
export const datasetValueQuestion: DatasetQueryResponse = {
  conversationId,
  kind: "value_question",
  questionId: "question-1",
  field: "Area",
  said: "Maadi",
  choices: [{ id: "choice-1", label: "المعادي" }],
};
export const datasetDeclined: DatasetQueryResponse = {
  conversationId,
  kind: "declined",
  reason: "not_available",
};

export const importReady: ImportPreview = {
  status: "ready",
  importId: "import-1",
  rowCount: 2,
  columns: [
    {
      index: 0,
      name: "Channel",
      renamed: null,
      samples: ["Search", "=1+1"],
      type: "category",
      toConfirm: [],
      missing: 0,
      formulas: 1,
    },
    {
      index: 1,
      name: "Column 2",
      renamed: "empty",
      samples: [],
      type: null,
      toConfirm: [],
      missing: 2,
      formulas: 0,
    },
  ],
};
export const importRefused: ImportPreview = { status: "refused", reason: "uneven_row", line: 3 };
export const importConfirmed: ConfirmImportRequest = {
  actionId: "5f0c7f5e-6a53-4a8e-9f0b-0d6f7a1f2c31",
  title: "Campaigns",
  replaces: null,
  shared: false,
  columns: [{ index: 0, name: "Channel", reading: "auto", fieldClass: "personal" }],
};
