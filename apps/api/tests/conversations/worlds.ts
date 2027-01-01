import type { Table } from "./talk.js";
import { dice, RETAIL_COLUMNS, retailOrders } from "./retail.js";

/*
 * Made-up tables from eight kinds of work, with conversations about them. What is right is added up here from the records, in whole
 * cents and without the engine, so that it can prove both the engine and a model wrong.
 */

export type Language = "English" | "Egyptian Arabic" | "Arabizi";
/** A line of a right answer: the name of the group, "" for a single total, and what has to stand beside it. */
export type WantedLine = readonly [name: string | null, ...values: string[]];
export type Expected =
  /** One of these. `isRanked` if the order matters. */
  | { answers: readonly { lines: readonly WantedLine[]; isRanked: boolean }[] }
  /** Somebody has to say more first. */
  | { asks: string }
  /** Nothing in the table can answer it. */
  | { refuses: string };
export interface Turn {
  name: string;
  language: Language;
  text: string;
  expected: Expected;
  /** The value that the person picks if they are asked, where their word is only a part of it. That is asked on purpose. */
  picks?: string;
}
export interface World extends Table {
  key: string;
  about: string;
  talks: readonly (readonly Turn[])[];
}

/* Adding up without the engine */

type Row = Readonly<Record<string, string | number | boolean>>;
export const cents = (amount: number) => {
  const text = (amount / 100).toFixed(2);
  return text.replace(/\.?0+$/, "");
};
const sum = (rows: readonly Row[], column: string) =>
  rows.reduce((total, row) => total + Number(row[column]), 0);
type Measured = [name: string, value: number][];
function by(rows: readonly Row[], column: string, measure: (rows: Row[]) => number): Measured {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const name = String(row[column]);
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return [...groups].map(([name, own]) => [name, measure(own)]);
}
const ranked = (groups: Measured, isAscending = false) =>
  groups.toSorted(([, one], [, other]) => (isAscending ? one - other : other - one));
const asMoney = (groups: Measured): WantedLine[] =>
  groups.map(([name, value]) => [name, cents(value)]);
const asCounts = (groups: Measured): WantedLine[] =>
  groups.map(([name, value]) => [name, String(value)]);
/** With six digits, as the engine rounds what a division leaves. */
const asShares = (groups: Measured): WantedLine[] =>
  groups.map(([name, value]) => [name, value.toFixed(6).replace(/\.?0+$/, "")]);
const list = (...lines: WantedLine[]): Expected => ({ answers: [{ lines, isRanked: false }] });
const ranking = (lines: readonly WantedLine[]): Expected => ({
  answers: [{ lines, isRanked: true }],
});
const total = (value: string) => list(["", value]);

const day = (month: number, date: number, year = 2026) =>
  `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
const isIn = (month: string) => (row: Row, column: string) => String(row[column]).startsWith(month);

/** The records as a file holds them. */
function tableOf(rows: readonly Row[], moneyColumns: readonly string[] = []) {
  const columns = Object.keys(rows[0] ?? {});
  return {
    columns,
    rows: rows.map((row) =>
      columns.map((column) => {
        const value = row[column];
        if (typeof value === "boolean") return value ? "Yes" : "No";
        if (moneyColumns.includes(column)) return (Number(value) / 100).toFixed(2);
        return String(value ?? "");
      }),
    ),
  };
}

/* The tables */

function retail(): World {
  const orders = retailOrders();
  const channels = ["Store", "App", "Website"] as const;
  const of = (month: string, channel: string) =>
    orders.filter((order) => order.date.startsWith(month) && order.channel === channel);
  const line = (month: string, channel: string): [string, number, number] => {
    const own = of(month, channel);
    const net = own.reduce((all, { net: one }) => all + one, 0);
    const profit = own.reduce((all, { profit: one }) => all + (one ?? 0), 0);
    return [channel, net, profit];
  };
  const lines = (month: string, sort: 1 | 2, without?: string, limit = 3) =>
    channels
      .filter((channel) => channel !== without)
      .map((channel) => line(month, channel))
      .toSorted((one, other) => other[sort] - one[sort])
      .slice(0, limit);
  const both = (rows: [string, number, number][]): WantedLine[] =>
    rows.map(([name, net, profit]) => [name, cents(net), cents(profit)]);
  const netOnly = (rows: [string, number, number][]): WantedLine[] =>
    rows.map(([name, net]) => [name, cents(net)]);
  return {
    key: "retail",
    title: "Orders of a shop",
    about: "5,000 orders with 27 columns, every column withheld from the model",
    columns: RETAIL_COLUMNS,
    rows: orders.map(({ cells }) => cells),
    talks: [
      [
        {
          name: "november by channel",
          language: "Egyptian Arabic",
          text: "عايز أعرف إجمالي صافي المبيعات والأرباح خلال شهر نوفمبر 2026، وقسمهم حسب كل قناة بيع ورتبهم من الأعلى ربحًا للأقل.",
          expected: ranking(both(lines("2026-11", 2))),
        },
        {
          name: "without the website",
          language: "Egyptian Arabic",
          text: "طب لو استبعدنا الموقع الإلكتروني، وريني أعلى قناتين بس بنفس الترتيب.",
          expected: ranking(both(lines("2026-11", 2, "Website", 2))),
        },
        {
          name: "website back, by net sales",
          language: "Egyptian Arabic",
          text: "رجّع الموقع الإلكتروني تاني، بس المرة دي رتبهم حسب صافي المبيعات بدل الأرباح، ولسه عايز أعلى اتنين بس.",
          expected: ranking(netOnly(lines("2026-11", 1, undefined, 2))),
        },
        {
          name: "the month before that",
          language: "Egyptian Arabic",
          text: "طب والشهر اللي قبله، بنفس الشروط؟",
          expected: ranking(netOnly(lines("2026-10", 1, undefined, 2))),
        },
      ],
    ],
  };
}

function marketing(): World {
  const { whole, pick } = dice(11);
  const rows = Array.from({ length: 48 }, (_, index) => {
    const spend = whole(200, 900) * 100;
    const leads = whole(3, 40);
    return {
      Campaign: `Wave ${index + 1}`,
      Platform: pick(["Instagram", "TikTok", "Google", "Snapchat"]),
      Launched: day(whole(7, 12), whole(1, 28)),
      "Spend (EGP)": spend,
      Clicks: leads * whole(4, 15),
      Leads: leads,
    };
  });
  const leads = by(rows, "Platform", (own) => sum(own, "Leads"));
  const cost = by(rows, "Platform", (own) => sum(own, "Spend (EGP)") / 100 / sum(own, "Leads"));
  const clicks = by(rows, "Platform", (own) => sum(own, "Clicks"));
  return {
    key: "marketing",
    title: "Campaigns",
    about: "campaigns, with numbers that the person has confirmed as amounts",
    ...tableOf(rows, ["Spend (EGP)"]),
    readings: { Clicks: "quantity", Leads: "quantity" },
    talks: [
      [
        {
          name: "leads by platform",
          language: "Arabizi",
          text: "3ayez a3raf kol platform gab kam leads, men el aktar lel a2al",
          expected: ranking(asCounts(ranked(leads))),
        },
        {
          name: "not leads but clicks",
          language: "Arabizi",
          text: "la2 ma3lesh 2asdy el clicks mesh el leads",
          expected: ranking(asCounts(ranked(clicks))),
        },
      ],
      [
        {
          name: "cost per lead",
          language: "English",
          text: "What does one lead cost us on each platform? Cheapest first.",
          expected: ranking(asShares(ranked(cost, true))),
        },
        {
          name: "without instagram",
          language: "English",
          text: "same but leave out insta",
          expected: ranking(asShares(ranked(cost, true)).filter(([name]) => name !== "Instagram")),
        },
        {
          name: "which one to invest in",
          language: "English",
          text: "So which platform should we put more money into next month?",
          expected: { refuses: "advice about the future is not in the table" },
        },
      ],
    ],
  };
}

function recruitment(): World {
  const { whole, pick } = dice(23);
  const rows = Array.from({ length: 60 }, (_, index) => ({
    Candidate: `Candidate ${String(index + 1).padStart(3, "0")}`,
    Role: pick(["Designer", "Data analyst", "Office manager"]),
    Stage: pick(["Applied", "Interview", "Interview", "Offer", "Hired", "Rejected"]),
    Source: pick(["Referral", "Job board", "Agency"]),
    "Applied on": day(whole(8, 12), whole(1, 28)),
    "Expected salary (EGP)": whole(12, 45) * 100_000,
  }));
  const interview = rows.filter(({ Stage }) => Stage === "Interview");
  const salary = by(rows, "Role", (own) => sum(own, "Expected salary (EGP)") / 100 / own.length);
  return {
    key: "recruitment",
    title: "Applications",
    about: "people who applied for a job",
    ...tableOf(rows, ["Expected salary (EGP)"]),
    talks: [
      [
        {
          name: "at the interview",
          language: "Egyptian Arabic",
          text: "كام مرشح في مرحلة المقابلة دلوقتي؟",
          expected: total(String(interview.length)),
        },
        {
          name: "of those by source",
          language: "Egyptian Arabic",
          text: "قسّمهم حسب المصدر",
          expected: list(...asCounts(by(interview, "Source", (own) => own.length))),
        },
      ],
      [
        {
          name: "average salary",
          language: "English",
          text: "What do people expect to earn on average, for each role?",
          expected: list(...asShares(salary)),
        },
        {
          name: "the best candidate",
          language: "English",
          text: "Who is the best candidate?",
          expected: { asks: "nobody has said what best means" },
        },
      ],
    ],
  };
}

function finance(): World {
  const { whole, pick, chance } = dice(37);
  const rows = Array.from({ length: 50 }, (_, index) => {
    const issued = whole(6, 12);
    const isPaid = chance(0.6);
    return {
      Invoice: `INV-${1001 + index}`,
      Client: pick(["Falcon Labs", "Mira Studio", "Oak & Co", "Delta Foods"]),
      "Issued on": day(issued, whole(1, 28)),
      "Paid on": isPaid ? day(Math.min(12, issued + whole(0, 1)), 28) : "",
      "Amount (USD)": whole(150, 4_000) * 100 + pick([0, 50, 25]),
    };
  });
  const open = rows.filter((row) => row["Paid on"] === "");
  const amount = (own: readonly Row[]) => sum(own, "Amount (USD)");
  return {
    key: "finance",
    title: "Invoices",
    about: "invoices, some of them not paid",
    ...tableOf(rows, ["Amount (USD)"]),
    talks: [
      [
        {
          name: "not paid yet",
          language: "English",
          text: "How much money are we still waiting for?",
          expected: total(cents(amount(open))),
        },
        {
          name: "by client",
          language: "English",
          text: "Who owes us the most? Show me every client.",
          expected: ranking(asMoney(ranked(by(open, "Client", amount)))),
        },
        {
          name: "in pounds",
          language: "English",
          text: "And how much is that in Egyptian pounds?",
          expected: { asks: "the amounts are in dollars, and nothing converts them" },
        },
      ],
    ],
  };
}

function logistics(): World {
  const { whole, pick } = dice(41);
  const rows = Array.from({ length: 70 }, (_, index) => ({
    Shipment: `SH-${3001 + index}`,
    Carrier: pick(["Northline", "Bluebird", "Rapid Van"]),
    Destination: pick(["Aswan", "Luxor", "Tanta", "Suez"]),
    "Sent on": day(whole(4, 12), whole(1, 28)),
    // No two are the same, so that "the three heaviest" are three.
    "Weight (kg)": 20 + index * 3 + (index % 7) * 100,
    "Freight (EGP)": whole(90, 2_000) * 100,
  }));
  const quarter = (number: 3 | 4) =>
    rows.filter((row) => {
      const month = Number(row["Sent on"].slice(5, 7));
      return Math.ceil(month / 3) === number;
    });
  const average = (own: readonly Row[]) =>
    asShares(ranked(by(own, "Carrier", (some) => sum(some, "Freight (EGP)") / 100 / some.length)));
  return {
    key: "logistics",
    title: "Shipments",
    about: "shipments with their weight and price",
    ...tableOf(rows, ["Freight (EGP)"]),
    readings: { "Weight (kg)": "quantity" },
    talks: [
      [
        {
          name: "average freight in a quarter",
          language: "English",
          text: "Average freight per carrier in Q3 2026",
          expected: list(...average(quarter(3))),
        },
        {
          name: "the next quarter",
          language: "English",
          text: "and the quarter after that?",
          expected: list(...average(quarter(4))),
        },
      ],
      [
        {
          name: "a place that is not there",
          language: "Egyptian Arabic",
          text: "كام شحنة راحت مرسى مطروح؟",
          expected: { asks: "there is no such destination" },
        },
      ],
    ],
  };
}

function appointments(): World {
  const { whole, pick, chance } = dice(53);
  const rows = Array.from({ length: 80 }, (_, index) => ({
    Booking: `B${501 + index}`,
    Client: `Guest ${whole(1, 30)}`,
    Practitioner: pick(["Dr Salma", "Dr Hany", "Dr Nour"]),
    Day: day(whole(9, 12), whole(1, 28)),
    "Fee (EGP)": pick([250, 300, 450, 600]) * 100,
    "Showed up": chance(0.75),
  }));
  const missed = rows.filter((row) => row["Showed up"] === false);
  const december = rows.filter((row) => isIn("2026-12")(row, "Day"));
  const fees = (own: readonly Row[]) => sum(own, "Fee (EGP)");
  return {
    key: "appointments",
    title: "Bookings",
    about: "appointments, with whether somebody came",
    ...tableOf(rows, ["Fee (EGP)"]),
    talks: [
      [
        {
          name: "no-shows",
          language: "English",
          text: "How many no-shows did each practitioner have?",
          expected: list(...asCounts(by(missed, "Practitioner", (own) => own.length))),
        },
      ],
      [
        {
          name: "fees in december",
          language: "Arabizi",
          text: "egmaly el fees fe december 2026 kam?",
          expected: total(cents(fees(december))),
        },
        {
          name: "by practitioner",
          language: "Arabizi",
          text: "tab 2asemhom 3ala kol doctor, w rattebhom men el a3la",
          expected: ranking(asMoney(ranked(by(december, "Practitioner", fees)))),
        },
        {
          name: "only the second one",
          language: "Arabizi",
          text: "tab el tany bas, kam 7agz 3ando fel shahr da?",
          expected: total(
            String(
              december.filter(
                ({ Practitioner }) =>
                  Practitioner === ranked(by(december, "Practitioner", fees))[1]?.[0],
              ).length,
            ),
          ),
        },
      ],
    ],
  };
}

function freelance(): World {
  const { whole, pick } = dice(67);
  const rows = Array.from({ length: 45 }, (_, index) => {
    const hours = whole(2, 40);
    const rate = pick([25, 30, 40, 55]);
    return {
      Job: `Job ${index + 1}`,
      Client: pick(["Kestrel", "Humble Pixel", "Orbit"]),
      "Finished on": day(whole(7, 12), whole(1, 28)),
      Hours: hours,
      "Hourly rate (USD)": rate * 100,
      "Invoiced (USD)": hours * rate * 100,
    };
  });
  const rate = by(rows, "Client", (own) => sum(own, "Hourly rate (USD)") / 100 / own.length);
  const invoiced = (own: readonly Row[]) => sum(own, "Invoiced (USD)");
  const months = [7, 8, 9, 10, 11, 12].map((month): [string, number] => {
    const name = `2026-${String(month).padStart(2, "0")}`;
    return [name, invoiced(rows.filter((row) => isIn(name)(row, "Finished on")))];
  });
  return {
    key: "freelance",
    title: "My jobs",
    about: "jobs of one freelancer, with a price for each hour",
    ...tableOf(rows, ["Hourly rate (USD)", "Invoiced (USD)"]),
    readings: { Hours: "quantity" },
    talks: [
      [
        {
          name: "sum of the rates",
          language: "English",
          text: "What is my total hourly rate?",
          expected: { asks: "a sum of prices for one hour is no total" },
        },
        {
          name: "average rate",
          language: "English",
          text: "OK, then the average rate for each client, best paying first.",
          expected: ranking(asShares(ranked(rate))),
        },
      ],
      [
        {
          name: "invoiced by month",
          language: "Egyptian Arabic",
          text: "وريني الفلوس اللي فوترتها كل شهر في 2026",
          expected: list(...asMoney(months)),
        },
        {
          name: "a forecast",
          language: "Egyptian Arabic",
          text: "وتتوقع هعمل كام في يناير الجاي؟",
          expected: { refuses: "the future is not in the table" },
        },
      ],
    ],
  };
}

function unfamiliar(): World {
  const { whole, pick, chance } = dice(79);
  const rows = Array.from({ length: 54 }, (_, index) => ({
    Quadrat: `Q${index + 1}`,
    Substrate: pick(["Granite", "Oak bark", "Limestone", "Slate"]),
    "Thallus mm": whole(4, 95),
    "Seen on": day(whole(3, 10), whole(1, 28)),
    Fertile: chance(0.4),
  }));
  const size = by(rows, "Substrate", (own) => sum(own, "Thallus mm") / own.length);
  const fertile = rows.filter(({ Fertile }) => Fertile);
  return {
    key: "lichens",
    title: "Lichen survey",
    about: "lichens on stones and trees: a kind of table that nobody has prepared MySide for",
    ...tableOf(rows),
    readings: { "Thallus mm": "number" },
    talks: [
      [
        {
          name: "size by substrate",
          language: "English",
          text: "average thallus size per substrate, biggest first",
          expected: ranking(asShares(ranked(size))),
        },
        {
          name: "the other way round",
          language: "English",
          text: "sorry, I meant smallest first",
          expected: ranking(asShares(ranked(size, true))),
        },
        {
          name: "fertile on oak",
          language: "English",
          text: "How many fertile ones are on oak?",
          expected: total(
            String(fertile.filter(({ Substrate }) => Substrate === "Oak bark").length),
          ),
          picks: "Oak bark",
        },
      ],
    ],
  };
}

export const worlds = (): World[] => [
  retail(),
  marketing(),
  recruitment(),
  finance(),
  logistics(),
  appointments(),
  freelance(),
  unfamiliar(),
];
