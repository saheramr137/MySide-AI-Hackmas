// Run by a person on the machine that has the database: npm run reset -w @myside/api
import { loadEnv } from "./config/env.js";
import { openDatabase } from "./infrastructure/database.js";
import { resetDemonstration } from "./modules/demo/reset.js";

const db = openDatabase(loadEnv().DATABASE_PATH);
try {
  resetDemonstration(db);
  console.log("The demonstration is back at its start. Open screens follow within seconds.");
} finally {
  db.close();
}
