// Started by the browser tests of the web app: the real app, with stand-ins for WorkOS and Box.
import { join } from "node:path";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/infrastructure/database.js";
import { box } from "../src/integrations/box/box.js";
import { authKit } from "../src/integrations/workos/authkit.js";
import { engineAnalysis } from "../src/modules/dataset-api/engine-analysis.js";
import { sqlitePreferences } from "../src/modules/preferences/preferences.store.js";
import { ORDERS_FOLDER, REPORTS_FOLDER } from "./fake-box.js";
import { fakeIdentity, realOwner, realPerson } from "./fake-identity.js";
import { API_KEY, CLIENT_ID, ORGANIZATION_ID, startFakeWorkOS } from "./fake-workos.js";

const { ACCOUNT, APP_URL = "", FAKE_BOX_URL = "", PORT } = process.env;
/** Anyone can register, without an invitation. */
const isOpen = ACCOUNT === "open";
/** As an installation that has just been set up: nobody has an account, and there is no example. */
const isNew = isOpen || ACCOUNT === "new";
/** Nobody has invited these people, and no organization knows them. */
const alone = { role: "", organizationId: null };
const db = openDatabase(":memory:", undefined, isNew ? "accounts" : "demo");

/** The real integration with its SDK. Only the service and its page are stand-ins. */
async function registration() {
  const workos = await startFakeWorkOS([
    { id: "user_salma", firstName: "Salma", role: "personal", ...(isOpen && alone) },
    { id: "user_omar", firstName: "Omar", role: "personal", ...(isOpen && alone) },
    { id: "user_nadia", firstName: "Nadia", role: "owner" },
    // Invited without a role of this app, and somebody of another organization.
    { id: "user_hana", firstName: "Hana", role: "member" },
    { id: "user_ziad", firstName: "Ziad", role: "personal", organizationId: "org_other" },
    { id: "user_yara", firstName: "Yara", ...alone },
    { id: "user_adam", firstName: "Adam", ...alone, isVerified: false },
  ]);
  return authKit({
    ...{ apiKey: API_KEY, clientId: CLIENT_ID, organizationId: ORGANIZATION_ID },
    cookiePassword: "a-test-password-of-32-characters",
    redirectUri: `${APP_URL}/api/session/callback`,
    offersSignUp: true,
    acceptsIndividuals: isOpen,
    api: workos.api,
  });
}

createApp({
  ...{ db, demoSignIn: false, tenantId: "org_bakery" },
  ...(isNew && { origin: APP_URL }),
  ...(isOpen && { personalAccounts: 2 }),
  identity: isNew
    ? await registration()
    : fakeIdentity(ACCOUNT === "personal" ? realPerson : realOwner),
  analysis: engineAnalysis(),
  preferences: sqlitePreferences(db),
  files: box({
    ...{ baseUrl: FAKE_BOX_URL, ordersFolder: ORDERS_FOLDER },
    ...{ uploadUrl: `${FAKE_BOX_URL}/upload`, reportsFolder: REPORTS_FOLDER },
    isDownloadAddress: (url) => url.origin === FAKE_BOX_URL,
  }),
  webDistDir: join(import.meta.dirname, "../../web/dist"),
}).listen(Number(PORT), "127.0.0.1", () => console.log("listening"));
