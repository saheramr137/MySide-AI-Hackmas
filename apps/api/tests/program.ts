import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";

/** Loaded before the server, which would otherwise call a provider if an address were lost on the way. */
const ONLY_LOCAL = `data:text/javascript,${encodeURIComponent(`
  const { fetch } = globalThis;
  globalThis.fetch = (url, init) => {
    if (new URL(url).hostname === "127.0.0.1") return fetch(url, init);
    console.error("LEFT THIS MACHINE for " + new URL(url).hostname);
    throw new Error("refused");
  };`)}`;

/** The program as it is started, with these settings and none of the developer's own. */
export async function startProgram(settings: Record<string, string>) {
  const free = createServer().listen(0, "127.0.0.1");
  await once(free, "listening");
  const port = (free.address() as AddressInfo).port;
  await new Promise((resolve) => free.close(resolve));
  const { PATH, SystemRoot, TEMP, TMPDIR } = process.env;
  const server = spawn(
    process.execPath,
    ["--import", ONLY_LOCAL, "--import", "tsx", "src/server.ts"],
    {
      cwd: join(import.meta.dirname, ".."),
      env: {
        ...{ PATH, SystemRoot, TEMP, TMPDIR },
        ...{ HOST: "127.0.0.1", PORT: String(port), DATABASE_PATH: ":memory:" },
        ...settings,
      },
    },
  );
  let said = "";
  const exited = once(server, "close").then(([code]) => code as number | null);
  const listening = new Promise<"listening">((resolve) => {
    for (const stream of [server.stdout, server.stderr]) {
      stream.on("data", (part: Buffer) => {
        said += part.toString();
        if (said.includes("listening on")) resolve("listening");
      });
    }
  });
  const outcome = await Promise.race([exited, listening]);
  return {
    outcome,
    url: `http://127.0.0.1:${port}`,
    said: () => said,
    /** Where a request would have gone, if this test let it. */
    left: () => [...said.matchAll(/LEFT THIS MACHINE for (\S+)/g)].map(([, host]) => host),
    stop: async () => {
      server.kill();
      await exited;
    },
  };
}
