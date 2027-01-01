import type { Dataset } from "../../src/modules/datasets/dataset.js";

/*
 * Reserved for the evaluation with a model. Do not run anything on these before then, and do not change the engine
 * because of them: a result on a table that was tuned for says nothing about a table that was not. They were
 * written after the engine, and no test uses them.
 */

export const clinicVisits: Dataset = {
  id: "clinic-visits",
  tenantId: "t1",
  version: 1,
  columns: ["Visit", "Dept.", "Waited (min)", "Fee", "Seen at", "Outcome", "Insurer"],
  rows: [
    ["V-310", "Eye", 25, "EGP 450", "2026-03-02", "Discharged", "Misr"],
    ["V-311", "Bones", 70, "EGP 600", "2026-03-02", "Follow-up", null],
    ["V-312", "Eye", 15, "EGP 450", "2026-03-09", "Follow-up", "Misr"],
    ["V-313", "Heart", 40, "EGP 900", "2026-03-10", "Referred", "Allianz"],
    ["V-314", "Bones", 55, "EGP 600", "2026-04-01", "Discharged", "Misr"],
    ["V-315", "Heart", null, "EGP 900", "2026-04-06", "Discharged", "Allianz"],
    ["V-316", "Eye", 35, "EGP 500", "2026-04-07", "Discharged", null],
    ["V-317", "Bones", 90, "EGP 650", "2026-04-18", "Referred", "Allianz"],
  ],
};

export const fleetTrips: Dataset = {
  id: "fleet-trips",
  tenantId: "t1",
  version: 1,
  columns: ["السائق", "Van", "km", "Fuel (EGP)", "Late?", "يوم الرحلة"],
  rows: [
    ["سامي", "Van 2", 120.5, 610, false, "2026-05-03"],
    ["هدى", "Van 1", 80, 400.75, true, "2026-05-03"],
    ["سامي", "Van 2", 60.25, 305, true, "2026-05-10"],
    ["ياسر", "Van 3", 200, 1015, false, "2026-05-12"],
    ["هدى", "Van 1", 95, null, false, "2026-06-01"],
    ["ياسر", "Van 3", 150.75, 760.5, true, "2026-06-04"],
    ["سامي", "Van 1", 40, 210, false, "2026-06-09"],
  ],
};
