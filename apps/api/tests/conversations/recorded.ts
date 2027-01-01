import type { Call } from "./talk.js";

/*
 * What Gemini proposed for the conversations in `worlds.ts` on 2026-12-31, word for word. Replayed, it shows that the code still turns these
 * plans into the right answers. It says nothing about what a model would propose today.
 */

export const RECORDED: Readonly<Record<string, readonly Call[]>> = {
  "retail/november by channel": [
    {
      tool: "plan_query",
      input: {
        groupBy: [
          {
            field: "Channel",
          },
        ],
        measures: [
          {
            op: "sum",
            field: "Net Sales (EGP)",
            as: "total_net_sales",
          },
          {
            as: "total_profit",
            op: "sum",
            field: "Profit (EGP)",
          },
        ],
        sort: [
          {
            direction: "desc",
            by: "total_profit",
          },
        ],
        where: [
          {
            from: "2026-11-01",
            field: "Order Date",
            to: "2026-11-30",
            op: "between",
          },
        ],
        kind: "summary",
      },
    },
  ],
  "retail/without the website": [
    {
      tool: "plan_query",
      input: {
        groupBy: [
          {
            field: "Channel",
          },
        ],
        sort: [
          {
            direction: "desc",
            by: "total_profit",
          },
        ],
        measures: [
          {
            op: "sum",
            field: "Net Sales (EGP)",
            as: "total_net_sales",
          },
          {
            field: "Profit (EGP)",
            as: "total_profit",
            op: "sum",
          },
        ],
        where: [
          {
            from: "2026-11-01",
            to: "2026-11-30",
            field: "Order Date",
            op: "between",
          },
          {
            names: ["Website", "الموقع الإلكتروني"],
            value: "Website",
            field: "Channel",
            op: "not_equals",
            said: "الموقع الإلكتروني",
          },
        ],
        limit: 2,
        kind: "summary",
      },
    },
  ],
  "retail/website back, by net sales": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        where: [
          {
            from: "2026-11-01",
            field: "Order Date",
            to: "2026-11-30",
            op: "between",
          },
        ],
        measures: [
          {
            field: "Net Sales (EGP)",
            as: "total_net_sales",
            op: "sum",
          },
          {
            op: "sum",
            field: "Profit (EGP)",
            as: "total_profit",
          },
        ],
        sort: [
          {
            direction: "desc",
            by: "total_net_sales",
          },
        ],
        groupBy: [
          {
            field: "Channel",
          },
        ],
        limit: 2,
      },
    },
  ],
  "retail/the month before that": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        measures: [
          {
            op: "sum",
            field: "Net Sales (EGP)",
            as: "total_net_sales",
          },
          {
            op: "sum",
            as: "total_profit",
            field: "Profit (EGP)",
          },
        ],
        where: [
          {
            field: "Order Date",
            to: "2026-10-31",
            op: "between",
            from: "2026-10-01",
          },
        ],
        limit: 2,
        groupBy: [
          {
            field: "Channel",
          },
        ],
        sort: [
          {
            by: "total_net_sales",
            direction: "desc",
          },
        ],
      },
    },
  ],
  "marketing/leads by platform": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        groupBy: [
          {
            field: "Platform",
          },
        ],
        sort: [
          {
            by: "total_leads",
            direction: "desc",
          },
        ],
        measures: [
          {
            field: "Leads",
            as: "total_leads",
            op: "sum",
          },
        ],
      },
    },
  ],
  "marketing/not leads but clicks": [
    {
      tool: "plan_query",
      input: {
        sort: [
          {
            by: "total_clicks",
            direction: "desc",
          },
        ],
        measures: [
          {
            op: "sum",
            field: "Clicks",
            as: "total_clicks",
          },
        ],
        groupBy: [
          {
            field: "Platform",
          },
        ],
        kind: "summary",
      },
    },
  ],
  "marketing/cost per lead": [
    {
      tool: "plan_query",
      input: {
        sort: [
          {
            direction: "asc",
            by: "cost_per_lead",
          },
        ],
        groupBy: [
          {
            field: "Platform",
          },
        ],
        kind: "summary",
        measures: [
          {
            as: "cost_per_lead",
            per: {
              field: "Leads",
              op: "sum",
            },
            op: "ratio",
          },
          {
            field: "Spend (EGP)",
            op: "sum",
            as: "total_spend",
          },
        ],
      },
    },
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        sort: [
          {
            by: "cost_per_lead",
            direction: "asc",
          },
        ],
        groupBy: [
          {
            field: "Platform",
          },
        ],
        measures: [
          {
            of: {
              op: "sum",
              field: "Spend (EGP)",
            },
            as: "cost_per_lead",
            per: {
              field: "Leads",
              op: "sum",
            },
            op: "ratio",
          },
        ],
      },
    },
  ],
  "marketing/without instagram": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        where: [
          {
            said: "insta",
            value: "insta",
            op: "not_equals",
            names: ["Instagram", "إنستجرام"],
            field: "Platform",
          },
        ],
        measures: [
          {
            op: "ratio",
            as: "cost_per_lead",
            of: {
              field: "Spend (EGP)",
              op: "sum",
            },
            per: {
              op: "sum",
              field: "Leads",
            },
          },
        ],
        groupBy: [
          {
            field: "Platform",
          },
        ],
        sort: [
          {
            by: "cost_per_lead",
            direction: "asc",
          },
        ],
      },
    },
  ],
  "marketing/which one to invest in": [
    {
      tool: "decline",
      input: {
        reason: "not_supported",
      },
    },
  ],
  "recruitment/at the interview": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        where: [
          {
            value: "Interview",
            values: ["Interview"],
            op: "equals",
            field: "Stage",
            said: "المقابلة",
          },
        ],
        measures: [
          {
            as: "total_candidates",
            op: "count",
          },
        ],
      },
    },
    {
      tool: "plan_query",
      input: {
        where: [
          {
            said: "المقابلة",
            value: "المقابلة",
            field: "Stage",
            op: "equals",
            names: ["Interview", "المقابلة"],
          },
        ],
        measures: [
          {
            as: "count",
            op: "count",
          },
        ],
        kind: "summary",
      },
    },
  ],
  "recruitment/of those by source": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        where: [
          {
            op: "equals",
            values: ["المقابلة"],
            value: "known-value-1",
            field: "Stage",
            said: "المقابلة",
          },
        ],
        measures: [
          {
            as: "count",
            op: "count",
          },
        ],
        groupBy: [
          {
            field: "Source",
          },
        ],
      },
    },
    {
      tool: "plan_query",
      input: {
        groupBy: [
          {
            field: "Source",
          },
        ],
        measures: [
          {
            as: "count",
            op: "count",
          },
        ],
        where: [
          {
            value: "known-value-1",
            op: "equals",
            said: "المقابلة",
            field: "Stage",
            values: ["المقابلة"],
          },
        ],
        sort: [],
        kind: "summary",
      },
    },
    {
      tool: "plan_query",
      input: {
        sort: [
          {
            direction: "desc",
            by: "count",
          },
        ],
        groupBy: [
          {
            field: "Source",
          },
        ],
        measures: [
          {
            op: "count",
            as: "count",
          },
        ],
        kind: "summary",
        where: [
          {
            op: "equals",
            field: "Stage",
            said: "المقابلة",
            value: "المقابلة",
            names: ["Interview", "المقابلة"],
          },
        ],
      },
    },
  ],
  "recruitment/average salary": [
    {
      tool: "plan_query",
      input: {
        groupBy: [
          {
            field: "Role",
          },
        ],
        measures: [
          {
            op: "avg",
            as: "avg_expected_salary",
            field: "Expected salary (EGP)",
          },
        ],
        kind: "summary",
      },
    },
  ],
  "recruitment/the best candidate": [
    {
      tool: "ask_question",
      input: {
        choices: ["Expected salary (EGP)", "Stage", "Source"],
        question: "Which field should be used to determine the best candidate?",
      },
    },
  ],
  "finance/not paid yet": [
    {
      tool: "plan_query",
      input: {
        where: [
          {
            op: "is_missing",
            field: "Paid on",
          },
        ],
        kind: "summary",
        measures: [
          {
            op: "sum",
            as: "total_waiting",
            field: "Amount (USD)",
          },
        ],
      },
    },
  ],
  "finance/by client": [
    {
      tool: "plan_query",
      input: {
        measures: [
          {
            op: "sum",
            as: "total_owed",
            field: "Amount (USD)",
          },
        ],
        kind: "summary",
        groupBy: [
          {
            field: "Client",
          },
        ],
        sort: [
          {
            direction: "desc",
            by: "total_owed",
          },
        ],
        where: [
          {
            op: "is_missing",
            field: "Paid on",
          },
        ],
      },
    },
  ],
  "finance/in pounds": [
    {
      tool: "decline",
      input: {
        reason: "not_supported",
      },
    },
  ],
  "logistics/average freight in a quarter": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        groupBy: [
          {
            field: "Carrier",
          },
        ],
        measures: [
          {
            field: "Freight (EGP)",
            as: "average_freight",
            op: "avg",
          },
        ],
        where: [
          {
            from: "2026-07-01",
            op: "between",
            field: "Sent on",
            to: "2026-09-30",
          },
        ],
      },
    },
  ],
  "logistics/the next quarter": [
    {
      tool: "plan_query",
      input: {
        groupBy: [
          {
            field: "Carrier",
          },
        ],
        where: [
          {
            from: "2026-10-01",
            field: "Sent on",
            to: "2026-12-31",
            op: "between",
          },
        ],
        kind: "summary",
        measures: [
          {
            op: "avg",
            field: "Freight (EGP)",
            as: "average_freight",
          },
        ],
      },
    },
  ],
  "logistics/a place that is not there": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        measures: [
          {
            as: "total_shipments",
            op: "count",
          },
        ],
        where: [
          {
            field: "Destination",
            said: "مرسى مطروح",
            op: "equals",
            value: "مرسى مطروح",
            names: ["Marsa Matrouh", "مرسى مطروح"],
          },
        ],
      },
    },
  ],
  "appointments/no-shows": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        where: [
          {
            value: "no",
            field: "Showed up",
            op: "equals",
            said: "no-shows",
          },
        ],
        groupBy: [
          {
            field: "Practitioner",
          },
        ],
        measures: [
          {
            op: "count",
            as: "no_shows",
          },
        ],
      },
    },
  ],
  "appointments/fees in december": [
    {
      tool: "plan_query",
      input: {
        measures: [
          {
            field: "Fee (EGP)",
            as: "total_fees",
            op: "sum",
          },
        ],
        where: [
          {
            field: "Day",
            from: "2026-12-01",
            op: "between",
            to: "2026-12-31",
          },
        ],
        kind: "summary",
      },
    },
  ],
  "appointments/by practitioner": [
    {
      tool: "plan_query",
      input: {
        where: [
          {
            from: "2026-12-01",
            op: "between",
            field: "Day",
            to: "2026-12-31",
          },
        ],
        measures: [
          {
            op: "sum",
            field: "Fee (EGP)",
            as: "total_fees",
          },
        ],
        kind: "summary",
        groupBy: [
          {
            field: "Practitioner",
          },
        ],
        sort: [
          {
            by: "total_fees",
            direction: "desc",
          },
        ],
      },
    },
  ],
  "appointments/only the second one": [
    {
      tool: "plan_query",
      input: {
        sort: [
          {
            by: "total_bookings",
            direction: "desc",
          },
        ],
        where: [
          {
            field: "Day",
            from: "2026-12-01",
            to: "2026-12-31",
            op: "between",
          },
          {
            op: "equals",
            field: "Practitioner",
            value: "line-2",
          },
        ],
        measures: [
          {
            field: "Booking",
            as: "total_bookings",
            op: "count",
          },
        ],
        groupBy: [
          {
            field: "Practitioner",
          },
        ],
        limit: 1,
        kind: "summary",
      },
    },
  ],
  "freelance/sum of the rates": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        measures: [
          {
            as: "total_hourly_rate",
            op: "avg",
            field: "Hourly rate (USD)",
          },
        ],
      },
    },
  ],
  "freelance/average rate": [
    {
      tool: "plan_query",
      input: {
        groupBy: [
          {
            field: "Client",
          },
        ],
        sort: [
          {
            direction: "desc",
            by: "avg_hourly_rate",
          },
        ],
        where: [],
        kind: "summary",
        measures: [
          {
            op: "avg",
            as: "avg_hourly_rate",
            per: {
              op: "sum",
            },
          },
        ],
      },
    },
    {
      tool: "plan_query",
      input: {
        where: [],
        measures: [
          {
            as: "avg_hourly_rate",
            per: {
              field: "Hours",
              op: "sum",
            },
            op: "avg",
          },
        ],
        groupBy: [
          {
            field: "Client",
          },
        ],
        kind: "summary",
        sort: [
          {
            direction: "desc",
            by: "avg_hourly_rate",
          },
        ],
      },
    },
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        groupBy: [
          {
            field: "Client",
          },
        ],
        where: [],
        measures: [
          {
            op: "ratio",
            per: {
              op: "sum",
              field: "Hours",
            },
            as: "avg_hourly_rate",
          },
        ],
        sort: [
          {
            direction: "desc",
            by: "avg_hourly_rate",
          },
        ],
      },
    },
    {
      tool: "plan_query",
      input: {
        sort: [
          {
            direction: "desc",
            by: "avg_hourly_rate",
          },
        ],
        where: [],
        groupBy: [
          {
            field: "Client",
          },
        ],
        kind: "summary",
        measures: [
          {
            as: "avg_hourly_rate",
            field: "Hourly rate (USD)",
            op: "avg",
          },
        ],
      },
    },
  ],
  "freelance/invoiced by month": [
    {
      tool: "plan_query",
      input: {
        measures: [
          {
            as: "total_invoiced",
            op: "sum",
            field: "Invoiced (USD)",
          },
        ],
        groupBy: [
          {
            bucket: "month",
            field: "Finished on",
          },
        ],
        where: [
          {
            to: "2026-12-31",
            op: "between",
            field: "Finished on",
            from: "2026-01-01",
          },
        ],
        kind: "summary",
      },
    },
  ],
  "freelance/a forecast": [
    {
      tool: "decline",
      input: {
        reason: "not_supported",
      },
    },
  ],
  "lichens/size by substrate": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        groupBy: [
          {
            field: "Substrate",
          },
        ],
        sort: [
          {
            by: "average_thallus_size",
            direction: "desc",
          },
        ],
        measures: [
          {
            op: "avg",
            as: "average_thallus_size",
            field: "Thallus mm",
          },
        ],
      },
    },
  ],
  "lichens/the other way round": [
    {
      tool: "plan_query",
      input: {
        groupBy: [
          {
            field: "Substrate",
          },
        ],
        limit: 50,
        where: [],
        kind: "summary",
        sort: [
          {
            direction: "asc",
            by: "average_thallus_size",
          },
        ],
        measures: [
          {
            op: "avg",
            field: "Thallus mm",
            as: "average_thallus_size",
          },
        ],
      },
    },
  ],
  "lichens/fertile on oak": [
    {
      tool: "plan_query",
      input: {
        kind: "summary",
        where: [
          {
            values: [],
            value: "yes",
            field: "Fertile",
            said: "fertile",
            op: "equals",
          },
          {
            value: "oak",
            said: "oak",
            values: [],
            op: "equals",
            field: "Substrate",
          },
        ],
        measures: [
          {
            as: "count_fertile_ones",
            op: "count",
          },
        ],
      },
    },
  ],
};

/**
 * Since 2027-01-01 a model has to give a reason for every division. What was recorded before has none, and stays word for word as it was. These
 * are not recorded: they are written for the questions whose words are not the name of the column.
 */
const REASONS: Readonly<Record<string, { said: string; names: readonly string[] }>> = {
  "retail/november by channel": {
    said: "كل قناة بيع",
    names: ["sales channel", "channel", "قناة البيع", "قناة"],
  },
  "recruitment/of those by source": { said: "المصدر", names: ["source", "مصدر"] },
  "appointments/by practitioner": {
    said: "kol doctor",
    names: ["practitioner", "doctor", "دكتور"],
  },
};

/** What was recorded for a question, with the reason for its division where one is needed. */
export function recordedFor(name: string): readonly Call[] | undefined {
  const reason = REASONS[name];
  return RECORDED[name]?.map(({ tool, input }) =>
    reason && "groupBy" in input && Array.isArray(input.groupBy)
      ? {
          tool,
          input: {
            ...input,
            groupBy: input.groupBy.map((division: object) => ({ ...division, ...reason })),
          },
        }
      : { tool, input },
  );
}
