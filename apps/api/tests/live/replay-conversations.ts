/*
 * Gives the plans that Gemini proposed in earlier runs of `conversations-live.ts` to the code as it is now, and judges the answers again.
 * Nothing is sent anywhere. It shows what the code makes of these plans, and nothing about what a model would propose today:
 *   npx tsx tests/live/replay-conversations.ts <folder with run-*.json> <file for the result>
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mock } from "node:test";
import type { AgentModel } from "../../src/modules/agent/workflow.js";
import { judge, secretsOf, unsupportedNumbers } from "../conversations/judge.js";
import { startTalk, textOf, type Call } from "../conversations/talk.js";
import { worlds } from "../conversations/worlds.js";

interface Recorded {
  world: string;
  turn: string;
  asked: string;
  verdict: string;
  tools?: Call[];
}
const [folder = "", output = ""] = process.argv.slice(2);
const runs = readdirSync(folder)
  .filter((name) => /^run-.*\.json$/.test(name))
  .sort();
for (const name of ["log", "info"] as const) console[name] = () => undefined;
const print = (text: string) => process.stdout.write(`${text}\n`);

const replayed: object[] = [];
const counts = new Map<string, number>();
const latest = new Map<string, { live: string; replay: string }>();
for (const run of runs) {
  const { outcomes } = JSON.parse(readFileSync(join(folder, run), "utf8")) as {
    outcomes: Recorded[];
  };
  // The day of that run, because the plans have days that follow from it.
  const [, day = "", hours = "", minutes = ""] = /^run-(\S+)T(\d\d)-(\d\d)/.exec(run) ?? [];
  mock.timers.enable({ apis: ["Date"], now: new Date(`${day}T${hours}:${minutes}:00Z`) });
  for (const world of worlds()) {
    if (!outcomes.some((one) => one.world === world.key && one.tools?.length)) continue;
    const talk = await startTalk(world);
    const secrets = secretsOf(world);
    let calls: Call[] = [];
    let turn = 0;
    let told = "";
    const model: AgentModel = ({ task, steps }) => {
      told += JSON.stringify([task, steps.map(({ observations }) => observations)]);
      // Where the code of today asks once more, a model that insists is the only one that a recording can stand for.
      const call = calls[Math.min(turn++, calls.length - 1)];
      return Promise.resolve({ calls: call ? [call] : [] });
    };
    talk.answerWith(model);
    for (const turns of world.talks) {
      talk.startAnew();
      let words = "";
      for (const { name, language, text, expected } of turns) {
        const recorded = outcomes.find((one) => one.world === world.key && one.turn === name);
        if (!recorded?.tools?.length) continue;
        if (recorded.asked !== text) throw new Error(`another question was recorded for ${name}`);
        mock.timers.tick(60_000);
        [calls, turn, told] = [recorded.tools, 0, ""];
        words += `\n${text}`;
        const reply = await talk.ask(text);
        const { verdict, why } = judge(reply, expected);
        const spoken = language === "English" ? "en" : "ar";
        const said = reply.kind === "answer" ? textOf(reply, spoken) : JSON.stringify(reply);
        const sent = told.replaceAll("Africa/Cairo", "");
        const outcome = {
          ...{ run: run.slice(4, 23), question: `${world.key}/${name}`, asked: text },
          ...{ live: recorded.verdict, replay: verdict, why },
          repeatedCalls: Math.max(0, turn - calls.length),
          unsupportedNumbers: reply.kind === "answer" ? unsupportedNumbers(reply) : [],
          leaked: secrets.filter((value) => sent.includes(value) && !words.includes(value)),
          said,
        };
        if (reply.kind !== "answer") words += `\n${said}`;
        replayed.push(outcome);
        counts.set(verdict, (counts.get(verdict) ?? 0) + 1);
        latest.set(outcome.question, { live: recorded.verdict, replay: verdict });
        const mark = recorded.verdict === verdict ? "=" : "*";
        print(
          `${mark} ${outcome.run} ${outcome.question}: live ${recorded.verdict}, replay ${verdict}${outcome.repeatedCalls > 0 ? `, last reply repeated ${outcome.repeatedCalls} times` : ""}${outcome.unsupportedNumbers.length + outcome.leaked.length > 0 ? " PROBLEM" : ""}`,
        );
      }
    }
    await talk.close();
  }
  mock.timers.reset();
}
const tally = (verdicts: Iterable<string>) => {
  const all = [...verdicts];
  return [...new Set(all)].map((one) => `${one}: ${all.filter((other) => other === one).length}`);
};
const summary = {
  note: "Replay of recorded model replies against the present code. No request was sent to a provider.",
  replies: replayed.length,
  questions: latest.size,
  allReplies: [...counts].map(([verdict, count]) => `${verdict}: ${count}`),
  lastReplyLive: tally([...latest.values()].map(({ live }) => live)),
  lastReplyReplayed: tally([...latest.values()].map(({ replay }) => replay)),
};
print(JSON.stringify(summary, null, 2));
if (output) writeFileSync(output, `${JSON.stringify({ summary, replayed }, null, 2)}\n`);
