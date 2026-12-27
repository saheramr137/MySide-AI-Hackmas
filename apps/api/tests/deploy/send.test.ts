import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterAll, describe, expect, it } from "vitest";
import { send } from "../../deploy/send.js";

const dir = mkdtempSync(join(tmpdir(), "myside-send-"));
const PACKAGE = join(dir, "myside.tgz");
writeFileSync(PACKAGE, "package");
afterAll(() => rmSync(dir, { recursive: true }));

const env = {
  SPRITE_TOKEN: "fm2_secret",
  SPRITE_NAME: "myside-test",
  COMMIT: "a".repeat(40),
  PACKAGE,
  PACKAGE_SHA256: createHash("sha256").update("package").digest("hex"),
};

function attempt(change: Record<string, string | undefined>, failsAt?: string) {
  const calls: string[] = [];
  let error = "";
  try {
    send({ ...env, ...change }, (args) => {
      calls.push(args.join(" "));
      if (failsAt && args.includes(failsAt)) throw new Error("fly failed");
    });
  } catch (caught) {
    error = String(caught);
  }
  return { calls, error };
}

describe("sending a package", () => {
  it("uploads, then deploys that commit under a lock, and never passes the token on", () => {
    const { calls, error } = attempt({});
    expect(error).toBe("");
    expect(calls).toHaveLength(3);
    expect(calls[2]).toMatch(/^sprites exec -s myside-test .* -- flock -n \S+ node \S+ deploy/);
    expect(calls[2]).toContain(`--commit ${env.COMMIT} --sha256 ${env.PACKAGE_SHA256}`);
    expect(calls[2]).not.toContain("--allow-schema-change");
    expect(calls.join()).not.toContain("fm2_");
  });

  it("allows a schema change only when that is asked for", () => {
    expect(attempt({ ALLOW_SCHEMA_CHANGE: "true" }).calls[2]).toContain("--allow-schema-change");
    expect(attempt({ ALLOW_SCHEMA_CHANGE: "false" }).calls[2]).not.toContain("--allow-schema");
  });

  it.each([
    ["SPRITE_TOKEN", undefined],
    ["SPRITE_NAME", ""],
    ["COMMIT", "main"],
    ["PACKAGE_SHA256", "0".repeat(64)],
  ])("contacts nobody if %s is missing or wrong", (name, value) => {
    const { calls, error } = attempt({ [name]: value });
    expect(calls).toEqual([]);
    expect(error).toMatch(/not valid|differs/);
    expect(error).not.toContain("fm2_");
  });

  it("starts nothing after a failed upload, and reports a failed deployment", () => {
    const upload = attempt({}, "push");
    expect(upload.calls).toHaveLength(1);
    expect(upload.error).toContain("Nothing was changed");
    expect(attempt({}, "exec").error).toContain("The deployment failed");
  });
});

/** Evaluates the real `if` of the workflow, whose operators mean the same in JavaScript. */
describe("when the workflow runs", () => {
  const workflow = readFileSync(
    join(import.meta.dirname, "../../../../.github/workflows/deploy.yml"),
    "utf8",
  );
  const condition = /if: >-\n([\s\S]*?)\n {4}runs-on/.exec(workflow)?.[1] ?? "";
  const repository = "team/myside";
  const run = {
    conclusion: "success",
    event: "push",
    head_branch: "main",
    head_repository: { full_name: repository },
  };
  const isStarted = (mode: string, github: object) =>
    Boolean(
      runInNewContext(condition, {
        github: { repository, ...github },
        vars: { SPRITE_DEPLOY: mode },
      }),
    );
  const afterCi = (change: object = {}) => ({
    event_name: "workflow_run",
    ref: "refs/heads/main",
    event: { workflow_run: { ...run, ...change } },
  });
  const byHand = (ref: string) => ({ event_name: "workflow_dispatch", ref, event: {} });

  it("is off unless it was turned on", () => {
    expect(condition).toContain("vars.SPRITE_DEPLOY");
    for (const mode of ["", "true", "off"]) {
      expect(isStarted(mode, afterCi())).toBe(false);
      expect(isStarted(mode, byHand("refs/heads/main"))).toBe(false);
    }
  });

  it("deploys by itself only after CI passed for a push to main", () => {
    expect(isStarted("automatic", afterCi())).toBe(true);
    expect(isStarted("manual", afterCi())).toBe(false);
    for (const change of [
      { conclusion: "failure" },
      { conclusion: "cancelled" },
      { event: "pull_request" },
      { head_branch: "feature/x" },
      { head_repository: { full_name: "stranger/myside" } },
    ]) {
      expect(isStarted("automatic", afterCi(change))).toBe(false);
    }
  });

  it("can be started by hand, for main only", () => {
    expect(isStarted("manual", byHand("refs/heads/main"))).toBe(true);
    expect(isStarted("manual", byHand("refs/heads/feature/x"))).toBe(false);
  });

  it("pins every action, and gives the secret only to the step that deploys", () => {
    const actions = [...workflow.matchAll(/uses: (\S+)/g)].map(([, action]) => action);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/^actions\/[\w-]+@[0-9a-f]{40}$/);
    expect(workflow.match(/secrets\./g)).toHaveLength(1);
    expect(workflow.indexOf("secrets.")).toBeGreaterThan(workflow.indexOf("\n  deploy:"));
    expect(workflow).not.toMatch(/pull_request_target|: write/);
  });
});
