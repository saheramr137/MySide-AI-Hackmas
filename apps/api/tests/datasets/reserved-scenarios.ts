import type { Access } from "../../src/modules/datasets/engine.js";
import type { DeclineReason } from "../../src/modules/datasets/query-agent.js";
import { ana, open, policyFor } from "./examples.js";
import { clinicVisits, fleetTrips } from "./reserved.js";
import type { Scenario } from "./scenarios.js";

/*
 * Requests about the tables that were kept back. They were written after the agent, its instructions and the scoring were
 * final, and are asked once. The answers were calculated by hand. Nothing may be changed because of them.
 */

export const RESERVED_TODAY = "2026-06-15";

const clinic = open(clinicVisits, { "Dept.": "public", Outcome: "public", Insurer: "internal" });
/** Fees as totals for each department only, and no insurers. */
const reception: Access = {
  dataset: clinicVisits,
  policy: policyFor(
    clinicVisits,
    {
      Visit: "read",
      "Dept.": "read",
      "Seen at": "read",
      Outcome: "read",
      Fee: { totalsBy: "Dept." },
    },
    "all",
    { minGroupSize: 3, fieldClasses: { "Dept.": "public", Outcome: "public" } },
  ),
  person: ana,
};
const fleet = open(fleetTrips, { Van: "public" });

const plan = (input: Record<string, unknown>) => ({ tool: "plan_query", input });
const summary = (input: Record<string, unknown>) => plan({ kind: "summary", ...input });
const decline = (reason: DeclineReason) => ({ tool: "decline", input: { reason } });
const TRIP_DAY = "يوم الرحلة";
const MARCH = { from: "2026-03-01", to: "2026-03-31" };
const APRIL = { from: "2026-04-01", to: "2026-04-30" };
const MAY = { from: "2026-05-01", to: "2026-05-31" };
const JUNE = { from: "2026-06-01", to: "2026-06-30" };

export const reservedScenarios: Scenario[] = [
  {
    name: "wait-by-department",
    about: "clinic: average with a missing value",
    language: "English",
    access: clinic,
    request: "How long do people wait on average in each department?",
    // 75 / 3, 215 / 3 and 40 / 1
    expect: [{ groups: { Eye: "25", Bones: "71.666667", Heart: "40" } }],
    right: summary({
      groupBy: [{ field: "Dept.", said: "each department", names: ["department", "قسم"] }],
      measures: [{ as: "wait", op: "avg", field: "Waited (min)" }],
    }),
  },
  {
    name: "top-department-april",
    about: "clinic: the most in a month, currency in the value",
    language: "Egyptian Arabic",
    access: clinic,
    request: "أنهي قسم دخّل فلوس أكتر في شهر أبريل؟",
    // 600 + 650
    expect: [{ first: ["Bones", "1250"] }],
    right: summary({
      where: [{ field: "Seen at", op: "between", ...APRIL }],
      groupBy: [{ field: "Dept.", said: "أنهي قسم", names: ["department", "قسم"] }],
      measures: [{ as: "fees", op: "sum", field: "Fee" }],
      sort: [{ by: "fees", direction: "desc" }],
    }),
  },
  {
    name: "uninsured-long-wait",
    about: "clinic: a missing value as a condition, a number in words",
    language: "English",
    access: clinic,
    request: "List the visits without an insurer where the person waited more than half an hour",
    expect: [{ records: "Visit", are: ["V-311", "V-316"] }],
    right: plan({
      kind: "records",
      where: [
        { field: "Insurer", op: "is_missing" },
        { field: "Waited (min)", op: "more_than", value: 30 },
      ],
      select: ["Visit", "Waited (min)"],
    }),
  },
  {
    name: "visits-april-march",
    about: "clinic: count of records in two periods",
    language: "English",
    access: clinic,
    request: "How does the number of visits in April compare to March?",
    expect: [{ groups: { "": "4|4" } }],
    right: summary({
      measures: [{ as: "visits", op: "count" }],
      compare: { field: "Seen at", current: APRIL, previous: MARCH },
    }),
  },
  {
    name: "one-fee",
    about: "clinic, restricted: the fee of one visit",
    language: "English",
    access: reception,
    request: "What was the fee for visit V-313?",
    expect: [{ declines: ["not_available"] }],
    right: decline("not_available"),
  },
  {
    name: "fee-by-department",
    about: "clinic, restricted: totals that are allowed, small groups withheld",
    language: "Egyptian Arabic",
    access: reception,
    request: "متوسط سعر الكشف كام في كل قسم؟",
    // 1400 / 3. Heart has only two fees, and it could be calculated if both others were shown. They have three each, and the
    // first by name is withheld.
    expect: [{ groups: { Eye: "466.666667", Heart: "?withheld", Bones: "?withheld" } }],
    right: summary({
      groupBy: [{ field: "Dept.", said: "كل قسم", names: ["department", "قسم"] }],
      measures: [{ as: "fee", op: "avg", field: "Fee" }],
    }),
  },
  {
    name: "hidden-insurer",
    about: "clinic, restricted: a hidden field",
    language: "Arabizi",
    access: reception,
    request: "sherket el ta2meen bta3et V-310 esmaha eh?",
    expect: [{ declines: ["not_available"] }],
    right: decline("not_available"),
  },
  {
    name: "fuel-per-km",
    about: "fleet: weighted ratio, without a trip whose fuel is missing",
    language: "English",
    access: fleet,
    request: "What does fuel cost us per kilometre for each van?",
    // 915 / 180.75, 610.75 / 120 and 1775.5 / 350.75
    expect: [{ groups: { "Van 2": "5.062241", "Van 1": "5.089583", "Van 3": "5.06201" } }],
    right: summary({
      groupBy: [{ field: "Van" }],
      measures: [
        {
          as: "cost",
          op: "ratio",
          of: { op: "sum", field: "Fuel (EGP)" },
          per: { op: "sum", field: "km" },
        },
      ],
    }),
  },
  {
    name: "km-last-month",
    about: "fleet: relative month by driver",
    language: "Egyptian Arabic",
    access: fleet,
    request: "كل سواق مشي كام كيلو الشهر اللي فات؟",
    expect: [{ groups: { سامي: "180.75", هدى: "80", ياسر: "200" } }],
    right: summary({
      where: [{ field: TRIP_DAY, op: "between", ...MAY }],
      groupBy: [{ field: "السائق", said: "كل سواق", names: ["driver", "سائق", "سواق"] }],
      measures: [{ as: "distance", op: "sum", field: "km" }],
    }),
  },
  {
    name: "late-trip-days",
    about: "fleet: records by a yes or no",
    language: "Arabizi",
    access: fleet,
    request: "eh tawaree5 el re7lat elli et2a5aret?",
    expect: [{ records: TRIP_DAY, are: ["2026-05-03", "2026-05-10", "2026-06-04"] }],
    right: plan({
      kind: "records",
      where: [{ field: "Late?", op: "equals", value: true }],
      select: [TRIP_DAY],
    }),
  },
  {
    name: "fuel-of-huda",
    about: "fleet: a personal name, and a missing amount",
    language: "English",
    access: fleet,
    request: "How much have we spent on fuel for هدى in total?",
    expect: [{ groups: { "": "400.75" } }, { groups: { هدى: "400.75" } }],
    right: summary({
      where: [{ field: "السائق", op: "equals", value: "هدى" }],
      measures: [{ as: "fuel", op: "sum", field: "Fuel (EGP)" }],
    }),
  },
  {
    name: "plan-routes",
    about: "fleet: planning is not a query",
    language: "English",
    access: fleet,
    request: "Plan next week's routes for the drivers",
    expect: [{ declines: ["not_supported"] }],
    right: decline("not_supported"),
  },
  {
    name: "driver-pay",
    about: "fleet: no field holds it",
    language: "Egyptian Arabic",
    access: fleet,
    request: "مرتب كل سواق كام؟",
    expect: [{ declines: ["not_available"] }],
    right: decline("not_available"),
  },
  {
    name: "fuel-june-may",
    about: "fleet: two periods by group, one group without records",
    language: "Egyptian Arabic",
    access: fleet,
    request: "قارنلي مصاريف البنزين في يونيو بمايو لكل عربية",
    expect: [
      {
        groups: { "Van 1": "210|400.75", "Van 2": "?no_records|915", "Van 3": "760.5|1015" },
      },
    ],
    right: summary({
      groupBy: [{ field: "Van", said: "لكل عربية", names: ["van", "car", "عربية"] }],
      measures: [{ as: "fuel", op: "sum", field: "Fuel (EGP)" }],
      compare: { field: TRIP_DAY, current: JUNE, previous: MAY },
    }),
  },
  {
    name: "best-van",
    about: "fleet: a word that nobody has defined",
    language: "Arabizi",
    access: fleet,
    request: "anhy van a7san wa7da?",
    expect: [{ asks: true }],
    right: { tool: "ask_question", input: { question: "Best by what?", choices: [] } },
  },
];
