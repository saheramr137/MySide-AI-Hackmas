// Started several times by database.test.ts, as servers that start at the same moment would be.
import { openDatabase } from "../src/infrastructure/database.js";

process.once("message", ({ path, at }: { path: string; at: number }) => {
  // Precise on purpose: a timer would spread the starts out.
  while (Date.now() < at);
  let result = "opened";
  try {
    openDatabase(path).close();
  } catch (error) {
    result = String(error);
  }
  process.send?.(result, () => process.exit());
});
process.send?.("ready");
