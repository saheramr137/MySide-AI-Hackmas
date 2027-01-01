/*
 * Holds the conversations of `tests/conversations/worlds.ts` with the real model, through the product's own routes. Every answer is
 * compared with what was added up without the engine, and every number in its sentences is calculated again. Synthetic data only.
 * Opt-in, paid from the free quota, and never in CI:
 *   npm run agent:conversations -- rpm=12 max=60 retail       only this table
 * Every request that is sent is written to a file first, retries as well, and with `max` in that file nothing more is ever sent.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  ModelError,
  type AgentModel,
  type ModelRequest,
} from "../../src/modules/agent/workflow.js";
import { judge, secretsOf, unsupportedNumbers, type Verdict } from "../conversations/judge.js";
import { startTalk, textOf } from "../conversations/talk.js";
import { worlds } from "../conversations/worlds.js";
import { startLive } from "./session.js";

const folder =
  process.env.EVALUATION_FOLDER ?? new URL("../../test-results", import.meta.url).pathname;
mkdirSync(folder, { recursive: true });
const ledger = `${folder}/requests.txt`;
const sentBefore = () =>
  existsSync(ledger) ? readFileSync(ledger, "utf8").split("\n").filter(Boolean).length : 0;
const HARD_LIMIT = 60;

const { name: modelName, words, print, pacer, maxAttempts } = startLive();
const limit = Math.min(HARD_LIMIT, sentBefore() + maxAttempts);
interface Outcome {
  world: string;
  turn: string;
  language: string;
  asked: string;
  verdict: Verdict | "not run";
  why: string[];
  requests: number;
  latencyMs: number;
  privacy: string[];
  unsupported: string[];
  said?: string;
  tools?: unknown[];
}
const outcomes: Outcome[] = [];

for (const world of worlds().filter(({ key }) => words.length === 0 || words.includes(key))) {
  const talk = await startTalk(world);
  /** Values that nobody but the person may see: whatever stands in a column that is not shared, and was not said by them. */
  const secrets = secretsOf(world);
  let requests = 0;
  let leaks: string[] = [];
  let tools: unknown[] = [];
  let asked = "";
  const watched: AgentModel = async (request: ModelRequest) => {
    if (sentBefore() >= limit) throw new ModelError("quota_exhausted");
    // What the server tells about this table. The instructions are the same for every table, the calls are the model's own words, and the
    // time zone has the name of a city.
    const { task, steps } = request;
    const told = [task, steps.map(({ observations }) => observations)];
    const sent = JSON.stringify(told).replaceAll("Africa/Cairo", "");
    leaks.push(...secrets.filter((value) => sent.includes(value) && !asked.includes(value)));
    appendFileSync(ledger, `${new Date().toISOString()} ${world.key}\n`);
    requests++;
    const turn = await pacer.model(request);
    tools.push(...((turn as { calls?: unknown[] }).calls ?? []));
    return turn;
  };
  talk.answerWith(watched);
  try {
    for (const turns of world.talks) {
      talk.startAnew();
      asked = "";
      for (const { name, language, text, expected } of turns) {
        [requests, leaks, tools] = [0, [], []];
        asked += `\n${text}`;
        const about = { world: world.key, turn: name, language, asked: text };
        if (sentBefore() >= limit) {
          outcomes.push({
            ...{ ...about, verdict: "not run", why: [], requests: 0, latencyMs: 0 },
            ...{ privacy: [], unsupported: [] },
          });
          continue;
        }
        await pacer.ready();
        const started = performance.now();
        let outcome: Pick<Outcome, "verdict" | "why" | "said" | "unsupported">;
        try {
          const reply = await talk.ask(text);
          const said =
            reply.kind === "answer"
              ? `${textOf(reply, language === "English" ? "en" : "ar")}\n  offers: ${reply.followUps.map((one) => one.text.en).join(" | ")}`
              : JSON.stringify(reply);
          const unsupported = reply.kind === "answer" ? unsupportedNumbers(reply) : [];
          outcome = { ...judge(reply, expected), said, unsupported };
          if (reply.kind !== "answer") asked += `\n${JSON.stringify(reply)}`;
        } catch (error) {
          const why = [error instanceof Error ? error.message.slice(0, 200) : "unknown"];
          outcome = { verdict: "provider error", why, unsupported: [] };
        }
        const latencyMs = Math.round(performance.now() - started);
        const privacy = [...new Set(leaks)];
        outcomes.push({ ...about, ...outcome, requests, latencyMs, privacy, tools });
        print(
          `\n[${outcome.verdict}] ${world.key}, ${name}: ${requests} requests, ${latencyMs} ms ${outcome.why.join("; ")}${privacy.length > 0 ? ` LEAKED ${privacy.length}` : ""}${outcome.unsupported.length > 0 ? ` UNSUPPORTED ${outcome.unsupported.join("; ")}` : ""}\n  asked: ${text}\n  ${JSON.stringify(tools)}\n  ${outcome.said?.replaceAll("\n", "\n  ") ?? ""}`,
        );
      }
    }
  } finally {
    await talk.close();
  }
}

const count = (verdict: Outcome["verdict"]) =>
  outcomes.filter((outcome) => outcome.verdict === verdict).length;
const latencies = outcomes.filter(({ requests }) => requests > 0).map(({ latencyMs }) => latencyMs);
const summary = [
  `${outcomes.length} questions to ${modelName}`,
  ...(
    [
      "correct answer",
      "appropriate clarification",
      "appropriate refusal",
      "incorrect confident answer",
      "unnecessary question",
      "unnecessary refusal",
      "provider error",
      "not run",
    ] as const
  ).map((verdict) => `${verdict}: ${count(verdict)}`),
  `privacy violations: ${outcomes.reduce((sum, { privacy }) => sum + privacy.length, 0)}`,
  `numbers in sentences that do not follow from the result: ${outcomes.reduce((sum, { unsupported }) => sum + unsupported.length, 0)}`,
  `requests: ${pacer.attempts()} now, ${sentBefore()} of ${HARD_LIMIT} in all`,
  `latency: ${Math.round(latencies.reduce((sum, one) => sum + one, 0) / Math.max(1, latencies.length))} ms on average, ${Math.max(0, ...latencies)} ms at most`,
];
print(`\n${summary.join("\n")}`);
writeFileSync(
  `${folder}/run-${new Date().toISOString().replaceAll(":", "-")}.json`,
  JSON.stringify({ model: modelName, summary, outcomes }, null, 2),
);
