// Started by the browser tests of the web app: the real app, with stand-ins for WorkOS and Box.
import { join } from "node:path";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/infrastructure/database.js";
import { box } from "../src/integrations/box/box.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { ORDERS_FOLDER, REPORTS_FOLDER } from "./fake-box.js";
import { fakeIdentity, realOwner, realPerson } from "./fake-identity.js";

const { ACCOUNT, FAKE_BOX_URL = "", PORT } = process.env;
const db = openDatabase(":memory:");
createApp({
  ...{ db, demoSignIn: false, tenantId: "org_bakery" },
  identity: fakeIdentity(ACCOUNT === "personal" ? realPerson : realOwner),
  analysis: engineAnalysis(),
  preferences: sqlitePreferences(db),
  files: box({
    ...{ baseUrl: FAKE_BOX_URL, ordersFolder: ORDERS_FOLDER },
    ...{ uploadUrl: `${FAKE_BOX_URL}/upload`, reportsFolder: REPORTS_FOLDER },
    isDownloadAddress: (url) => url.origin === FAKE_BOX_URL,
  }),
  webDistDir: join(import.meta.dirname, "../../web/dist"),
}).listen(Number(PORT), "127.0.0.1", () => console.log("listening"));
