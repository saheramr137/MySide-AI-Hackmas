import { describe, expect, test } from "vitest";
import * as shown from "@/features/landing/role-data";
import { ar } from "@/i18n/ar";
import { en } from "@/i18n/en";
import { REQUESTS } from "@/i18n/landing";
import { EXAMPLES } from "../../../api/src/modules/dataset-api/examples";
import { runPlan } from "../../../api/src/modules/datasets/engine";

/*
 * The public page shows answers without asking for them. Here the product's own engine works them out again, from the
 * tables that come with the product. When a table or a rule changes, the page has to change with it.
 */

function ask(name: string, plan: object, role = "owner") {
  const example = EXAMPLES.find(({ id }) => id === `example-${name}`);
  if (!example) throw new Error(`There is no example called ${name}`);
  const { id, columns, rows, interpretations = {}, policy } = example;
  return runPlan(
    {
      dataset: { id, tenantId: "t", version: 1, columns, rows, interpretations },
      policy: { tenantId: "t", datasetId: id, ...policy },
      person: { userId: "p", tenantId: "t", roles: [role] },
    },
    { dataset: { id, version: 1 }, ...plan },
  );
}

/** The records of an answer, in its order. */
function records(name: string, plan: object, role?: string) {
  const answer = ask(name, { kind: "records", ...plan }, role);
  if (answer.kind !== "records") throw new Error("These are not records");
  return answer.rows;
}

/** The value of each measure, for each group of an answer. */
function figures(name: string, plan: object) {
  const answer = ask(name, { kind: "summary", ...plan });
  if (answer.kind !== "summary") throw new Error("This is not a summary");
  return answer.groups.map(({ by, figures: all }) => [
    ...by,
    ...Object.values(all).map((figure) => ("value" in figure ? figure.value : null)),
  ]);
}

const unpaid = [{ field: "Paid", op: "equals", value: false }];
const isMissing = (field: string) => [{ field, op: "is_missing" }];
const oldestFirst = (field: string) => [{ field, direction: "asc" }];
const count = { as: "records", op: "count" };

describe("the answers on the public page are the product's own", () => {
  test("numbers: what is unpaid, by client", () => {
    const byClient = figures("invoices", {
      where: unpaid,
      groupBy: [{ field: "Client" }],
      measures: [
        { as: "unpaid", op: "sum", field: "Amount" },
        { as: "amounts", op: "count", field: "Amount" },
      ],
      sort: [{ measure: "unpaid", direction: "desc" }],
    });
    expect(
      shown
        .unpaidByClient()
        .map(({ client, invoices, amount }) => [
          client,
          Number(amount).toString(),
          invoices.length.toString(),
        ]),
    ).toEqual(byClient);

    const [all] = figures("invoices", {
      where: unpaid,
      measures: [{ as: "unpaid", op: "sum", field: "Amount" }],
    });
    const amounts = shown.invoices.unpaid.map(({ amount }) => amount);
    expect([Number(shown.total(amounts)).toString()]).toEqual(all);
    // The invoice that the page names, because it is in none of the totals.
    expect(
      records("invoices", { select: ["Invoice"], where: [...unpaid, ...isMissing("Amount")] }),
    ).toEqual([["INV-310"]]);
  });

  test("people: where everyone is in the process, and who sees what of them", () => {
    const people = shown.candidates.map(({ name, team, stage, applied }) => [
      name,
      team,
      stage.charAt(0).toUpperCase() + stage.slice(1),
      applied,
    ]);
    const select = ["Candidate", "Team", "Stage", "Applied"];
    expect(records("candidates", { select })).toEqual(people);
    expect(records("candidates", { select }, "baker")).toEqual(people);

    // Two notes on the page: only one role has phone numbers, and salaries are averages for everybody.
    const phones = { select: ["Candidate", "Phone"] };
    expect(records("candidates", phones)).toEqual(
      shown.candidates.map(({ name, phone }) => [name, phone]),
    );
    expect(() => records("candidates", phones, "baker")).toThrow('There is no field "Phone"');
    expect(() => records("candidates", { select: ["Expected salary"] })).toThrow("Only counts");
    expect(
      figures("candidates", {
        groupBy: [{ field: "Team" }],
        measures: [{ as: "average", op: "avg", field: "Expected salary" }, count],
      }),
    ).toEqual(
      shown.averageSalaries().map(({ team, average }) => [
        team,
        average.toString(),
        // No team is smaller than the smallest group that may have an average.
        shown.candidates.filter((candidate) => candidate.team === team).length.toString(),
      ]),
    );
  });

  test("code: which issues are open, the oldest first", () => {
    expect(
      records("issues", {
        select: ["Key", "Component", "Severity", "Opened"],
        where: isMissing("Closed"),
        sort: oldestFirst("Opened"),
      }),
    ).toEqual(
      shown.openIssues.map(({ key, component, severity, opened }) => [
        ...[key, component, severity, opened],
      ]),
    );
  });

  test("decisions and outcomes: what is running, and what is waiting for payment", () => {
    const money = (fee: string | null) => fee && `EGP ${Number(fee).toLocaleString("en-US")}.00`;
    expect(
      records("projects", {
        select: ["Project", "Client", "Fee", "Hours", "Started"],
        where: [{ field: "Status", op: "equals", value: "In progress" }],
        sort: oldestFirst("Started"),
      }),
    ).toEqual(
      shown.running.map(({ name, client, fee, hours, started }) => [
        ...[name, client, money(fee), hours, started],
      ]),
    );

    const where = [{ field: "Status", op: "equals", value: "Waiting for payment" }];
    expect(
      records("projects", {
        select: ["Project", "Client", "Fee"],
        where,
        sort: [{ field: "Fee", direction: "desc" }],
      }),
    ).toEqual(shown.waiting.map(({ name, client, fee }) => [name, client, money(fee)]));
    expect(
      figures("projects", { where, measures: [{ as: "f", op: "sum", field: "Fee" }] }),
    ).toEqual([[Number(shown.total(shown.waiting.map(({ fee }) => fee))).toString()]]);
  });

  test("audiences: what a lead costs in each channel, and where nobody can say", () => {
    const spend = { op: "sum", field: "Spend (EGP)" };
    const leads = { op: "sum", field: "Leads" };
    const answer = figures("campaigns", {
      groupBy: [{ field: "Channel" }],
      measures: [
        { as: "spend", ...spend },
        { as: "leads", ...leads },
        { as: "cost", op: "ratio", of: spend, per: leads },
      ],
    });
    const costs = shown.channels.map((channel) => [
      channel.name,
      channel.spend.toString(),
      channel.leads?.toString() ?? null,
      channel.leads ? (channel.spend / channel.leads).toFixed(6) : null,
    ]);
    expect(costs.toSorted()).toEqual(answer.toSorted());
  });

  test("movement: what has not arrived", () => {
    expect(
      records("shipments", {
        select: ["Shipment", "Destination", "Carrier", "Sent"],
        where: isMissing("Delivered"),
        sort: oldestFirst("Sent"),
      }),
    ).toEqual(shown.underWay.map(({ id, to, carrier, sent }) => [id, to, carrier, sent]));
  });

  test("places: the flats with three rooms in Maadi", () => {
    expect(
      records("listings", {
        select: ["الرقم", "السعر", "مفروشة"],
        where: [
          { field: "عدد الغرف", op: "equals", value: 3 },
          { field: "المنطقة", op: "equals", value: "المعادي" },
        ],
      }),
    ).toEqual(
      shown.flats.map(({ id, price, isFurnished }) => [
        id,
        `EGP ${Number(price).toLocaleString("en-US")}`,
        isFurnished,
      ]),
    );
  });
});

test("the request in the example is one that the product offers in both languages", () => {
  expect(en.agent.requests.tasks).toContain(REQUESTS.en);
  expect(ar.agent.requests.tasks).toContain(REQUESTS.ar);
});
