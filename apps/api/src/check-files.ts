// Run by a person on the machine that has the settings, before the app uses them: npm run check:files -w @myside/api
import { loadEnv } from "./config/env.js";
import { box } from "./integrations/box/box.js";
import { checkFiles } from "./modules/files/check.js";

const { box: settings } = loadEnv();
if (!settings) {
  console.error("Box is not configured. See .env.example.");
  process.exitCode = 1;
} else {
  const files = box({
    baseUrl: settings.BOX_CONNECTOR_URL,
    ordersFolder: settings.BOX_ORDERS_FOLDER_ID,
    uploadUrl: settings.BOX_UPLOAD_CONNECTOR_URL,
    reportsFolder: settings.BOX_REPORTS_FOLDER_ID,
  });
  const isWorking = await checkFiles(files, (line) => console.log(line));
  process.exitCode = isWorking ? 0 : 1;
}
