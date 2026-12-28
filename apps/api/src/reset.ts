// Run by a person on the machine that has the database: npm run reset -w @myside/api
import { loadEnv } from "./config/env.js";
import { openDatabase } from "./infrastructure/database.js";
import { HttpError } from "./middleware/errors.js";
import { resetDemonstration } from "./modules/demo/reset.js";

const db = openDatabase(loadEnv().DATABASE_PATH);
try {
  resetDemonstration(db);
  console.log("The demonstration is back at its start. Open screens follow within seconds.");
} catch (error) {
  if (!(error instanceof HttpError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
