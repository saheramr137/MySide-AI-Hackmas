/** Runs in the workflow: uploads a package to the Sprite and starts `release.ts` there. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const REMOTE = "/home/sprite/myside-releases";

/** Runs flyctl, which reads the token from SPRITE_TOKEN, and throws if it fails. */
export type Fly = (args: string[]) => void;

export function send(env: NodeJS.ProcessEnv, fly: Fly): void {
  const need = (name: string, pattern: RegExp) => {
    const value = env[name] ?? "";
    if (!pattern.test(value)) throw new Error(`${name} is missing or not valid`);
    return value;
  };
  need("SPRITE_TOKEN", /^fm2_\S+$/);
  const name = need("SPRITE_NAME", /^[a-z0-9][a-z0-9-]*$/);
  const commit = need("COMMIT", /^[0-9a-f]{40}$/);
  const sha256 = need("PACKAGE_SHA256", /^[0-9a-f]{64}$/);
  const archive = need("PACKAGE", /./);
  if (createHash("sha256").update(readFileSync(archive)).digest("hex") !== sha256) {
    throw new Error("The package is not the one that was built: its SHA-256 differs");
  }

  const target = ["-s", name];
  const script = join(import.meta.dirname, "release.ts");
  // .mts: outside a package, Node.js would otherwise have to guess that it is a module.
  const remoteScript = `${REMOTE}/release.mts`;
  const uploaded = `${REMOTE}/incoming/${commit}.tgz`;
  try {
    fly(["sprites", "file", "push", "-p", ...target, archive, uploaded]);
    fly(["sprites", "file", "push", "-p", ...target, script, remoteScript]);
  } catch {
    throw new Error("The upload failed. Nothing was changed");
  }
  const options = ["--no-stdin", "--no-port-forward", "--timeout", "12m"];
  // The lock ends with the process, and also stops a person from deploying at the same moment.
  const lock = ["flock", "-n", `${REMOTE}/lock`];
  const command = ["node", remoteScript, "deploy", "--commit", commit];
  const details = ["--sha256", sha256, "--archive", uploaded];
  if (env.ALLOW_SCHEMA_CHANGE === "true") details.push("--allow-schema-change");
  try {
    fly(["sprites", "exec", ...target, ...options, "--", ...lock, ...command, ...details]);
  } catch {
    throw new Error(
      "The deployment failed, or another one is running. The lines above say what is live",
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    send(process.env, (args) => void execFileSync("fly", args, { stdio: "inherit" }));
  } catch (error) {
    console.error(`FAILED: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exitCode = 1;
  }
}
