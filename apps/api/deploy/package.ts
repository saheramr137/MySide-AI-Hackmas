/** After `npm run build`: writes what a server needs, and nothing else, to a .tgz and prints its SHA-256. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CONTENT = [
  "package.json",
  "package-lock.json",
  "packages/contracts/package.json",
  "packages/contracts/dist",
  "apps/api/package.json",
  "apps/api/dist",
  "apps/web/package.json", // npm needs every workspace that the lockfile names.
  "apps/web/dist",
];
const FORBIDDEN =
  /(^|\/)(node_modules|\.env[^/]*|\.npmrc|\.git|[^/]*\.(db|sqlite)[^/]*|[^/]*\.log)(\/|$)/;

export function createPackage(root: string): { archive: Buffer; sha256: string } {
  const options = { cwd: root, maxBuffer: 256 * 1024 * 1024 };
  const archive = execFileSync("tar", ["-czf", "-", ...CONTENT], options);
  const files = execFileSync("tar", ["-tzf", "-"], { ...options, input: archive }).toString();
  const forbidden = files.split(/\r?\n/).filter((file) => FORBIDDEN.test(file));
  if (forbidden.length > 0) throw new Error(`Must not be deployed: ${forbidden.join(", ")}`);
  return { archive, sha256: createHash("sha256").update(archive).digest("hex") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = process.argv[2] ?? "myside.tgz";
  const { archive, sha256 } = createPackage(process.cwd());
  writeFileSync(target, archive);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `sha256=${sha256}\n`);
  console.log(`${sha256}  ${target}  (${readFileSync(target).length} bytes)`);
}
