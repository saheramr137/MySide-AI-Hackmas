import { transaction, type Database } from "../../infrastructure/database.js";
import { seedRecords } from "../../infrastructure/schema.js";

/**
 * Returns the shared records to the demo data and everyone to the original views, all at once. Versions go
 * up and never back, so a screen that is still open cannot act on records it has not seen. Kept: past
 * actions, so that a late retry is not performed again, and sign-ins and confirmed preferences.
 */
export function resetDemonstration(db: Database): void {
  transaction(db, () => {
    db.exec("DELETE FROM orders; DELETE FROM tasks; DELETE FROM previews");
    seedRecords(db);
    db.exec(`
      UPDATE records_version SET version = version + 1;
      UPDATE views SET version = version + 1, spec = NULL;
    `);
  });
}
