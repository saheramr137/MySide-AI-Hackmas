/*
 * Whether the real Gemini understands what somebody says about themselves, where the rules of the server do not. Made-up records only.
 *
 *   npm run agent:focus                    what the rules understand alone, and which sentences would go to the model. Nothing is sent
 *   npm run agent:focus -- --live rpm=10   asks the model: one to three requests for each sentence that is left, about 20 in all
 *
 * The code compares every proposal with what was meant. Nothing is confirmed, so nothing is stored either.
 */
import { randomUUID } from "node:crypto";
import type { DatasetQueryResponse, FocusContent } from "@myside/contracts";
import { engineAnalysis } from "../../src/modules/dataset-api/engine-analysis.js";
import { startServer } from "../server.js";
import { startLive } from "./session.js";

const isLive = process.argv.includes("--live");
if (isLive) process.argv.splice(process.argv.indexOf("--live"), 1);

const ROWS = [
  "Row ID,Period,Source,Net value (EGP),Contribution (EGP),Days",
  "R1,2026-08-01,Direct,400,120,2",
  "R2,2026-08-31,Partner,600,180,4",
  "R3,2026-09-01,Direct,600,150,4",
  "R4,2026-09-07,Direct,300,60,6",
  "R5,2026-09-21,Partner,500,30,8",
  "R6,2026-09-30,Partner,0,0,",
];
const september = { kind: "fixed", from: "2026-09-01", to: "2026-09-30" };
interface Case {
  text: string;
  /** What has to be in the proposal, or the kind of another answer. */
  wanted: object[] | DatasetQueryResponse["kind"][];
}
const CASES: Case[] = [
  {
    text: "Honestly, what's left for us at the end of September has to come to 300 EGP, that's all I look at",
    wanted: [{ kind: "goal", target: "300", period: september }],
  },
  {
    text: "Anything that took longer than four days in September worries me, tell me which source it was",
    wanted: [{ kind: "flag", field: "Days", op: "more_than", value: "4", by: "Source" }],
  },
  {
    text: "عايز نصيبنا في سبتمبر 2026 يوصل 300 جنيه، وقسمهولي حسب المصدر",
    wanted: [{ kind: "goal", target: "300", period: september }],
  },
  {
    text: "خد بالك من أي حاجة قعدت أكتر من 4 أيام في سبتمبر",
    wanted: [{ kind: "flag", field: "Days", op: "more_than", value: "4" }],
  },
  {
    text: "For us the number of days is the turnaround",
    wanted: [{ kind: "meaning", field: "Days" }],
  },
  { text: "I want it to be better", wanted: ["question", "declined", "focus"] },
  { text: "What was the net value by source in September?", wanted: ["answer"] },
];

const live = isLive ? startLive() : null;
/** Whether the model was asked about the sentence of now. */
const state = { isAsked: false };
const server = await startServer({
  analysis: engineAnalysis((request) => {
    state.isAsked = true;
    return live ? live.pacer.model(request) : Promise.resolve({ calls: [] });
  }),
});
let failed = 0;
try {
  const person = await server.signIn("owner");
  const read = (await (
    await fetch(`${server.url}/api/datasets/imports`, {
      method: "POST",
      headers: { cookie: person.cookie, "content-type": "text/csv" },
      body: ROWS.join("\n"),
    })
  ).json()) as { importId: string; columns: { index: number; name: string }[] };
  const { body } = await person.post(`/api/datasets/imports/${read.importId}/confirm`, {
    ...{ actionId: randomUUID(), title: "Results", replaces: null, shared: false },
    columns: read.columns.map(({ index, name }) => ({
      ...{ index, name, fieldClass: "internal", reading: name === "Days" ? "quantity" : "auto" },
    })),
  });
  const datasetId = (body as { id: string }).id;
  for (const { text, wanted } of CASES) {
    state.isAsked = false;
    await live?.pacer.ready();
    const { status, body: reply } = await person.post("/api/datasets/query", { datasetId, text });
    const response = reply as DatasetQueryResponse;
    if (!live) {
      console.log(
        `${state.isAsked ? "would go to the model" : `understood alone: ${response.kind}`}\n  ${text}`,
      );
      continue;
    }
    const contents: FocusContent[] =
      status === 200 && response.kind === "focus_proposal"
        ? response.proposal.items.map(({ content }) => content)
        : [];
    const isRight = wanted.every((one) =>
      typeof one === "string"
        ? (wanted as string[]).includes(response.kind)
        : contents.some((content) =>
            Object.entries(one).every(
              ([key, value]) =>
                JSON.stringify((content as Record<string, unknown>)[key]) === JSON.stringify(value),
            ),
          ),
    );
    if (!isRight) failed++;
    live.print(
      `${isRight ? "ok  " : "FAIL"} ${text}\n     ${JSON.stringify(contents.length > 0 ? contents : response).slice(0, 400)}`,
    );
  }
} finally {
  await server.stop();
}
console.log(
  isLive
    ? `\n${failed} of ${CASES.length} were not as meant`
    : "\nNothing was sent. Add --live to ask the model.",
);
process.exitCode = failed === 0 ? 0 : 1;
