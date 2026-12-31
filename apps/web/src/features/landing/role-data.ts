import type { Role } from "@/i18n/landing";

/*
 * Rows of the made-up tables that come with the product: apps/api/src/modules/dataset-api/examples.ts.
 * tests/unit/role-data.test.ts asks the product's own engine the same questions, and compares its answers with these.
 */

export const invoices = {
  unpaid: [
    { id: "INV-302", client: "Delta Foods", amount: "860.20" },
    { id: "INV-303", client: "Orion Labs", amount: "4300.00" },
    { id: "INV-304", client: "Nile Studio", amount: "1980.35" },
    { id: "INV-306", client: "Delta Foods", amount: "1120.90" },
    { id: "INV-308", client: "Harbor Co", amount: "940.40" },
    { id: "INV-309", client: "Nile Studio", amount: "2205.25" },
    { id: "INV-310", client: "Delta Foods", amount: null },
  ],
  currency: "EUR",
} as const;

export type Stage = "screening" | "interview" | "offer";
export interface Candidate {
  name: string;
  phone: string;
  team: string;
  stage: Stage;
  applied: string;
}
const candidate = (number: string, team: string, stage: Stage, applied: string): Candidate => ({
  ...{ name: `Candidate ${number}`, phone: `010000000${number}` },
  ...{ team, stage, applied },
});
export const candidates: readonly Candidate[] = [
  candidate("01", "Design", "interview", "2026-10-05"),
  candidate("02", "Design", "offer", "2026-10-11"),
  candidate("03", "Data", "screening", "2026-10-20"),
  candidate("04", "Data", "interview", "2026-11-02"),
  candidate("05", "Design", "interview", "2026-11-05"),
  candidate("06", "Data", "offer", "2026-11-09"),
  candidate("07", "Support", "screening", "2026-11-16"),
  candidate("08", "Data", "interview", "2026-11-28"),
  candidate("09", "Support", "interview", "2026-12-01"),
  candidate("10", "Design", "screening", "2026-12-06"),
  candidate("11", "Data", "screening", "2026-12-12"),
  candidate("12", "Design", "offer", "2026-12-15"),
  candidate("13", "Support", "offer", "2026-12-17"),
  candidate("14", "Support", "screening", "2026-12-20"),
  candidate("15", "Support", "interview", "2026-12-22"),
];
export const STAGES: readonly Stage[] = ["screening", "interview", "offer"];

/** What is expected on average in each team of five. The product gives nobody more than this. */
export function averageSalaries() {
  return [
    { team: "Data", average: 32000 },
    { team: "Design", average: 19800 },
    { team: "Support", average: 13100 },
  ];
}

/** Closed is empty. The oldest first. */
export const openIssues = [
  { key: "APP-5", component: "Web", severity: "medium", opened: "2026-11-04" },
  { key: "APP-7", component: "Mobile", severity: "low", opened: "2026-11-17" },
  { key: "APP-9", component: "API", severity: "low", opened: "2026-12-02" },
  { key: "APP-10", component: "Mobile", severity: "high", opened: "2026-12-08" },
  { key: "APP-12", component: "API", severity: "medium", opened: "2026-12-20" },
] as const;

/** The status is "In progress". The oldest first. */
export const running = [
  { name: "Mobile app", client: "Orion Labs", fee: "64000.00", hours: 118, started: "2026-09-15" },
  { name: "Online shop", client: "Harbor Co", fee: "41500.00", hours: 60, started: "2026-11-02" },
  { name: "Year report", client: "Delta Foods", fee: null, hours: 6, started: "2026-12-08" },
] as const;

/** The status is "Waiting for payment". */
export const waiting = [
  { name: "Icons", client: "Orion Labs", fee: "5250.00" },
  { name: "Newsletter", client: "Harbor Co", fee: "3600.00" },
] as const;

/** Added up over the campaigns of a channel, in EGP. */
export const channels = [
  { name: "Email", spend: 1850, leads: 83 },
  { name: "Search", spend: 54800.85, leads: 551 },
  { name: "Social", spend: 26551.15, leads: 223 },
  { name: "Print", spend: 11000, leads: 0 },
  { name: "Radio", spend: 7000, leads: null },
] as const;

/** Delivered is empty. */
export const underWay = [
  { id: "SH-510", to: "Port Said", carrier: "Swift Post", sent: "2026-12-13" },
  { id: "SH-511", to: "Alexandria", carrier: "Nile Express", sent: "2026-12-18" },
  { id: "SH-512", to: "Mansoura", carrier: "Delta Cargo", sent: "2026-12-22" },
] as const;

/** Three rooms, in Maadi. */
export const flats = [
  { id: "ع-101", price: "6250000", isFurnished: true },
  { id: "ع-110", price: "5900000", isFurnished: false },
] as const;

/** Adds amounts as whole cents, so that nothing is lost to rounding. */
export function total(amounts: readonly (string | null)[]): string {
  const cents = amounts.reduce((sum, amount) => sum + Math.round(Number(amount ?? 0) * 100), 0);
  return (cents / 100).toFixed(2);
}

/** What each client has not paid, the largest first. */
export function unpaidByClient() {
  const clients = [...new Set(invoices.unpaid.map(({ client }) => client))];
  return clients
    .map((client) => {
      const theirs = invoices.unpaid.filter((invoice) => invoice.client === client);
      return {
        client,
        invoices: theirs.filter(({ amount }) => amount !== null).map(({ id }) => id),
        amount: total(theirs.map(({ amount }) => amount)),
      };
    })
    .toSorted((a, b) => Number(b.amount) - Number(a.amount));
}

interface RolePicture {
  name: string;
  width: number;
  height: number;
  focus: string;
  /** Writing can be read in it, so it is never mirrored. */
  hasWriting?: boolean;
}

export const PICTURES: Record<Role, RolePicture> = {
  accountant: { name: "desk", width: 1600, height: 1200, focus: "50% 60%" },
  recruiter: { name: "chairs", width: 1600, height: 1067, focus: "24% 50%" },
  developer: { name: "code", width: 1600, height: 1067, focus: "60% 40%", hasWriting: true },
  manager: { name: "manager", width: 1600, height: 1067, focus: "52% 60%" },
  marketer: { name: "heads", width: 1600, height: 1067, focus: "40% 50%" },
  operations: { name: "train", width: 1600, height: 1067, focus: "15% 50%" },
  property: { name: "room", width: 1600, height: 1067, focus: "24% 50%" },
  owner: { name: "loft", width: 1600, height: 1073, focus: "72% 50%" },
};
