import { transaction, type Database } from "../../infrastructure/database.js";
import type { DatasetPolicy, StoredCell } from "./analysis.js";
import { addVersion } from "./store.js";

/*
 * Made-up tables from unrelated kinds of work, so that nobody needs a file to try MySide. No person or company in them is real.
 */

interface Example {
  id: string;
  title: string;
  columns: string[];
  rows: StoredCell[][];
  policy: Pick<DatasetPolicy, "grants" | "fieldClasses" | "minGroupSize">;
}

const read = (...names: string[]) =>
  Object.fromEntries(names.map((name) => [name, "read" as const]));
/** Everyone in the organization can read all of it. */
const everyone = (columns: string[]): DatasetPolicy["grants"] =>
  ["owner", "baker"].map((role) => ({ to: { role }, fields: read(...columns), rows: "all" }));

const campaigns = ["Campaign", "Channel", "Spend (EGP)", "Leads", "Started"];
const listings = ["الرقم", "المنطقة", "عدد الغرف", "السعر", "مفروشة", "تاريخ الإدراج"];
const invoices = ["Invoice", "Client", "Issued", "Due", "Amount", "Paid"];
const issues = ["Key", "Component", "Severity", "Opened", "Closed", "Points"];

export const EXAMPLES: Example[] = [
  {
    id: "example-campaigns",
    title: "Marketing campaigns",
    columns: campaigns,
    rows: [
      ["Autumn search", "Search", 12400.5, 124, "2026-10-04"],
      ["Brand terms", "Search", 8200.25, 96, "2026-10-19"],
      ["Student offer", "Social", 6400, 41, "2026-10-22"],
      ["Reels test", "Social", 3100.75, 12, "2026-11-02"],
      ["Winter search", "Search", 15900, 171, "2026-11-08"],
      ["Newsletter 11", "Email", 900, 38, "2026-11-12"],
      ["Metro posters", "Print", 11000, 0, "2026-11-15"],
      ["Look-alikes", "Social", 7250.4, 66, "2026-11-23"],
      ["Newsletter 12", "Email", 950, 45, "2026-12-01"],
      ["Year-end search", "Search", 18300.1, 160, "2026-12-03"],
      ["Gift guide", "Social", 9800, 104, "2026-12-07"],
      ["Radio spot", "Radio", 7000, null, "2026-12-10"],
    ],
    policy: {
      grants: everyone(campaigns),
      fieldClasses: { Channel: "public", Started: "public", Campaign: "internal" },
    },
  },
  {
    id: "example-listings",
    title: "عقارات للبيع",
    columns: listings,
    rows: [
      ["ع-101", "المعادي", 3, "EGP 6,250,000", true, "2026-10-06"],
      ["ع-102", "الزمالك", 2, "USD 240,000", true, "2026-10-14"],
      ["ع-103", "المعادي", 2, "EGP 4,100,000", false, "2026-10-29"],
      ["ع-104", "مدينة نصر", 3, "EGP 3,650,000", false, "2026-11-03"],
      ["ع-105", "الزمالك", 4, "EGP 14,500,000", true, "2026-11-11"],
      ["ع-106", "مدينة نصر", 2, "EGP 2,900,000", false, "2026-11-20"],
      ["ع-107", "المعادي", 4, "EGP 9,800,000", true, "2026-12-02"],
      ["ع-108", "الزمالك", 3, "USD 310,000", null, "2026-12-09"],
      ["ع-109", "مدينة نصر", 3, "السعر عند الاتصال", false, "2026-12-13"],
      ["ع-110", "المعادي", 3, "EGP 5,900,000", false, "2026-12-17"],
    ],
    policy: { grants: everyone(listings), fieldClasses: { المنطقة: "internal" } },
  },
  {
    id: "example-candidates",
    title: "Recruitment",
    columns: ["Candidate", "Phone", "Team", "Stage", "Applied", "Expected salary"],
    rows: [
      ["Candidate 01", "01000000001", "Design", "Interview", "2026-10-05", 18000],
      ["Candidate 02", "01000000002", "Design", "Offer", "2026-10-11", 21000],
      ["Candidate 03", "01000000003", "Data", "Screening", "2026-10-20", 30000],
      ["Candidate 04", "01000000004", "Data", "Interview", "2026-11-02", 34000],
      ["Candidate 05", "01000000005", "Design", "Interview", "2026-11-05", 19500],
      ["Candidate 06", "01000000006", "Data", "Offer", "2026-11-09", 36000],
      ["Candidate 07", "01000000007", "Support", "Screening", "2026-11-16", 12000],
      ["Candidate 08", "01000000008", "Data", "Interview", "2026-11-28", 31000],
      ["Candidate 09", "01000000009", "Support", "Interview", "2026-12-01", 13000],
      ["Candidate 10", "01000000010", "Design", "Screening", "2026-12-06", 17500],
      ["Candidate 11", "01000000011", "Data", "Screening", "2026-12-12", 29000],
      ["Candidate 12", "01000000012", "Design", "Offer", "2026-12-15", 23000],
    ],
    policy: {
      // Nobody gets single salaries, and only one role gets phone numbers.
      grants: [
        {
          to: { role: "owner" },
          fields: {
            ...read("Candidate", "Phone", "Team", "Stage", "Applied"),
            "Expected salary": { totalsBy: "Team" },
          },
          rows: "all",
        },
        {
          to: { role: "baker" },
          fields: read("Candidate", "Team", "Stage", "Applied"),
          rows: "all",
        },
      ],
      minGroupSize: 5,
      fieldClasses: { Team: "public", Stage: "public", Applied: "public" },
    },
  },
  {
    id: "example-invoices",
    title: "Customer invoices",
    columns: invoices,
    rows: [
      ["INV-301", "Nile Studio", "2026-10-02", "2026-11-01", "EUR 1,250.10", true],
      ["INV-302", "Delta Foods", "2026-10-09", "2026-11-08", "EUR 860.20", false],
      ["INV-303", "Orion Labs", "2026-10-21", "2026-11-20", "EUR 4,300.00", false],
      ["INV-304", "Nile Studio", "2026-11-03", "2026-12-03", "EUR 1,980.35", false],
      ["INV-305", "Harbor Co", "2026-11-10", "2026-12-10", "EUR 615.05", true],
      ["INV-306", "Delta Foods", "2026-11-18", "2026-12-18", "EUR 1,120.90", false],
      ["INV-307", "Orion Labs", "2026-11-27", "2026-12-27", "EUR 2,750.00", true],
      ["INV-308", "Harbor Co", "2026-12-04", "2027-01-03", "EUR 940.40", false],
      ["INV-309", "Nile Studio", "2026-12-11", "2027-01-10", "EUR 2,205.25", false],
      ["INV-310", "Delta Foods", "2026-12-19", "2027-01-18", null, false],
    ],
    policy: {
      // Finance is for the owner.
      grants: [{ to: { role: "owner" }, fields: read(...invoices), rows: "all" }],
      fieldClasses: { Client: "internal", Issued: "public", Due: "public" },
    },
  },
  {
    id: "example-issues",
    title: "Software issues",
    columns: issues,
    rows: [
      ["APP-1", "API", "high", "2026-10-01", "2026-10-04", 3],
      ["APP-2", "Web", "low", "2026-10-08", "2026-10-30", 1],
      ["APP-3", "API", "medium", "2026-10-15", "2026-10-19", 2],
      ["APP-4", "Mobile", "high", "2026-10-27", "2026-11-05", 5],
      ["APP-5", "Web", "medium", "2026-11-04", null, 3],
      ["APP-6", "API", "high", "2026-11-09", "2026-11-10", 8],
      ["APP-7", "Mobile", "low", "2026-11-17", null, 1],
      ["APP-8", "Web", "high", "2026-11-25", "2026-12-01", 5],
      ["APP-9", "API", "low", "2026-12-02", null, 2],
      ["APP-10", "Mobile", "high", "2026-12-08", null, 8],
      ["APP-11", "Web", "medium", "2026-12-14", "2026-12-18", 3],
      ["APP-12", "API", "medium", "2026-12-20", null, 2],
    ],
    policy: {
      grants: everyone(issues),
      fieldClasses: { Component: "public", Severity: "public", Opened: "public", Closed: "public" },
    },
  },
];

/** Gives an organization the examples that it does not have yet. */
export function addExamples(db: Database, tenantId: string): void {
  const known = db.prepare("SELECT 1 FROM datasets WHERE tenant_id = ? AND id = ?");
  const missing = () => EXAMPLES.filter(({ id }) => !known.get(tenantId, id));
  if (missing().length === 0) return;
  transaction(db, () => {
    // Read again: another server may have been faster.
    for (const example of missing()) {
      addVersion(db, { ...example, tenantId, source: "example", interpretations: {} });
    }
  });
}
