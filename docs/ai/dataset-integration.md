# Questions about any table: proposal for API and Web

**This is the proposal of the AI area, kept for its reasons.** The API and Web areas have since drafted the contract, the routes and the pages in PRs #47, #48 and #49. Where they
differ from this page, they are right. The engine and the agent are in `apps/api/src/modules/datasets`, and nothing calls them yet. Their state is in
[progress](progress.md#ms-d02-07--questions-about-any-table).

## The rule for everything below

The browser sends what the person typed or picked, and names of things. The server looks up everything else.

| Comes from the browser                                      | Never accepted from it, and refused by `z.strictObject`                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| A dataset ID, a text, a conversation ID, the ID of a choice | Tenant, user, role, policy, field classes, a plan, earlier messages, a dataset version, the date |

An ID is not a permission. Each request checks again that the conversation belongs to this person, and that the policy still allows the dataset.

## Who does what

| Area | Work                                                                                                                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------- |
| API  | Stores datasets, versions, policies and conversations; the routes; limits on requests; maps errors                     |
| Web  | A page with the question, the answer, its evidence, and the two kinds of questions back; wording in English and Arabic |
| AI   | `runQueryAgent`, `runPlan` and `profileFor`. No route, storage or wording                                              |
| All  | Agree on the schemas, then add them to `packages/contracts`                                                            |

## 1. Datasets and versions

A version never changes. New data makes a new version, and answers keep the number of the one they used.

```ts
import type { Policy, Person } from "./access.js";
import type { Dataset } from "./dataset.js";

/** Called by the server's own import, not by a public route. */
export interface DatasetStore {
  /** Stores the next version. `basedOn` is the version that the writer has seen, or null for a new dataset. */
  addVersion(input: {
    tenantId: string;
    datasetId: string;
    basedOn: number | null;
    title: string;
    columns: string[];
    rows: Dataset["rows"];
    /** What a person has confirmed, such as that days come before months. */
    interpretations?: Dataset["interpretations"];
  }): { version: number };
  /** The latest version with the policy, looked up by the tenant of the session. Null if there is none. */
  find(
    tenantId: string,
    datasetId: string,
  ): { title: string; dataset: Dataset; policy: Policy } | null;
}

/** Without a grant nobody sees anything. Without a class a field counts as personal, and its values stay on the server. */
export const examplePolicy: Policy = {
  tenantId: "tenant-1",
  datasetId: "invoices",
  grants: [
    {
      to: { role: "manager" },
      fields: {
        Client: "read",
        Due: "read",
        Status: "read",
        Amount: "read",
        Salary: { totalsBy: "Team" },
        Team: "read",
      },
      rows: "all",
    },
  ],
  minGroupSize: 5,
  fieldClasses: { Status: "public", Team: "public", Client: "internal" },
};

/** From the session. Roles have to be stored with the person, not sent by them. */
export type PersonFromSession = (sessionToken: string) => Person | null;
```

- An import calls `profileFor` once before the version becomes the latest, so that a table that cannot be used is refused then.
- When a policy or class changes, no new version is needed: it is read on every request.
- Only an administrator may change policies and classes. A wrong `public` sends values to Google.

## 2. What the browser may know about a dataset

`GET /api/datasets` lists `id`, `title` and `version` of those that this person can open. `GET /api/datasets/:id` adds the fields:

```ts
import type { FieldProfile } from "./profile.js";

/** `profileFor(access)` in the words of the page. Nothing says that there are other fields or records. */
export interface DatasetView {
  id: string;
  title: string;
  version: number;
  recordCount: number;
  fields: {
    name: string;
    type: FieldProfile["type"];
    /** Needs somebody to confirm how it is read. */
    unclear: readonly string[] | null;
    totalsOnly: { by: string | null } | null;
  }[];
}
```

This is for the person. The model gets less: see [Privacy](#7-privacy).

## 3. Questions

`POST /api/datasets/query`

```ts
import { z } from "zod";

const Id = z.string().min(1).max(100);
export const DatasetQueryRequestSchema = z.union([
  /** A first question, or the next one in a conversation. */
  z.strictObject({
    datasetId: Id,
    text: z.string().trim().min(1).max(1_000),
    conversationId: Id.optional(),
  }),
  /** The answer to a question about a value. IDs only: the server knows what they stand for. */
  z.strictObject({ conversationId: Id, questionId: Id, choiceId: Id }),
]);
export type DatasetQueryRequest = z.infer<typeof DatasetQueryRequestSchema>;
```

## 4. Conversations

```ts
import type { ChosenValue } from "./disclosure.js";
import type { Plan } from "./plan.js";

/** Kept by the server. The browser has only the ID, which is random and cannot be guessed. */
export interface StoredConversation {
  id: string;
  tenantId: string;
  userId: string;
  datasetId: string;
  /**
   * What the person wrote, and the questions that the model asked. Never the values that the code offered. `hidden` are values in
   * a question that the model did not see. They are never returned, and are taken out again before the model reads the turn.
   */
  turns: { from: "person" | "you"; text: string; hidden?: string[] }[];
  /** Of the last answer. Its records and results are not kept. */
  previousPlan: Plan | null;
  /** The open question about a value. A choice ID works once, and only with this question ID. */
  open: {
    questionId: string;
    request: string;
    field: string;
    said: string;
    choices: { id: string; value: string }[];
  } | null;
  chosen: ChosenValue[];
  expiresAt: string;
}
```

How the server continues:

```ts
import type { AgentModel } from "../agent/workflow.js";
import { dayIn } from "./calendar.js";
import { runQueryAgent } from "./query-agent.js";

export async function continueConversation(
  model: AgentModel,
  person: Person,
  store: DatasetStore,
  /** Already checked: it is of this tenant and user, and has not expired. */
  conversation: StoredConversation,
  request: string,
  timeZone: string,
  cancelled: AbortSignal,
) {
  // Looked up again every time, so a changed policy or version counts at once.
  const found = store.find(person.tenantId, conversation.datasetId);
  if (!found) return null;
  const { dataset, policy } = found;
  const { answer } = await runQueryAgent(
    model,
    request,
    {
      access: { dataset, policy, person },
      today: dayIn(timeZone, new Date()),
      timeZone,
      earlier: conversation.turns.slice(-6),
      previousPlan: conversation.previousPlan ?? undefined,
      chosen: conversation.chosen,
    },
    { cancelled },
  );
  return answer;
}
```

| After                        | The server stores                                  | Next request                                                      |
| ---------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- |
| `answer`                     | The text as a turn, and the plan as `previousPlan` | A new text, such as "only for February"                           |
| `question` by the model      | The text and the question as turns                 | The person's reply as `text`                                      |
| `value_question` by the code | The text and the choices in `open`; no turn        | A choice: added to `chosen`, and the **same** text is asked again |
| `declined` or an error       | Nothing                                            | A new text                                                        |

- The agent checks `previousPlan` against today's profile, and drops it if one field in it is not allowed any more. The new plan is checked in full anyway.
- If the dataset has a new version, the conversation continues with it, and the answer has the new number. The page says so.
- `earlier` and `previousPlan` help the model to understand. Neither gives access to anything.
- Delete conversations after a short time, such as one day. They hold what people wrote.
- Limit requests for each person with the existing `request-limits.ts`: one question can send up to 5 requests to Gemini.

## 5. Answers

```ts
import type { Operation } from "./explain.js";
import type { DeclineReason, Limitation } from "./query-agent.js";
import type { Result } from "./result.js";

export type DatasetQueryResponse = { conversationId: string } & (
  | {
      kind: "answer";
      operation: Operation;
      /** Lists or calculated groups, and `evidence` with the version, filters, methods, records left out and warnings. */
      result: Result;
      groupedBy: string[];
      limitations: readonly Limitation[];
    }
  /** Written by the model: show it as plain text, never as HTML or a link. */
  | { kind: "question"; question: string; choices: readonly string[] }
  /** Made by the code. The page words it: "Which “Area” do you mean by “Cairo”?" */
  | {
      kind: "value_question";
      questionId: string;
      field: string;
      said: string;
      choices: { id: string; label: string }[];
    }
  | { kind: "declined"; reason: DeclineReason }
);
```

"How much overdue money does each client still owe us?" gives:

```json
{
  "conversationId": "c_7Qm…",
  "kind": "answer",
  "operation": "breakdown",
  "groupedBy": ["Client"],
  "result": {
    "kind": "summary",
    "total": 2,
    "groups": [
      { "by": ["Delta"], "figures": { "overdue": { "value": "0.2", "unit": "EUR", "used": 1 } } },
      { "by": ["Nour Ltd"], "figures": { "overdue": { "value": "0.1", "unit": "EUR", "used": 1 } } }
    ],
    "evidence": {
      "dataset": { "id": "receivables", "version": 3 },
      "filters": [
        {
          "field": "Due",
          "op": "less_than",
          "value": "2026-03-15",
          "kept": 2,
          "removed": 3,
          "undecided": 1
        }
      ],
      "calculations": [{ "measure": "overdue", "method": "sum", "fields": ["Open amount"] }],
      "warnings": [{ "code": "conflicting_values", "field": "Due", "count": 1 }]
    }
  }
}
```

The example is shortened: `evidence` also has the second filter, `fields` and `rows`.

What the page has to do:

- `value` is an exact decimal **text**. Format it, but do not calculate with it. A `null` always has a `reason`; never show it as 0.
- `byCurrency` has one amount for each currency. Never add them.
- With a comparison, a figure has `current`, `previous`, `change` and `changePercent`.
- Show the filters, the version and the warnings with every answer. `explain.ts` is English only, so the page words `evidence` in its own language.
- `value_matched_by_sound` means that a name was found in another script: show which value was used.
- Column names, values and `question` were written by others. Show them only as text.

## 6. Errors and what is not possible

"Not possible" is an answer with status 200, because nothing failed.

| Situation                                                        | Response                                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| A field that is not there, or not for this person                | 200, `declined`, `not_available`. Never say which of the two it is |
| A forecast, a change to data, tables together, a median          | 200, `declined`, `not_supported`                                   |
| Not understood, or the model did not get further                 | 200, `declined`, `not_understood`                                  |
| A body with other keys, such as `policy` or `previousPlan`       | 400 `BAD_REQUEST`                                                  |
| No session                                                       | 401 `UNAUTHENTICATED`                                              |
| No such dataset, no grant, or another tenant's (`not_available`) | 404 `NOT_FOUND`, always with the same text                         |
| Another person's conversation, or an expired one                 | 404 `NOT_FOUND`, the same                                          |
| A choice that was used, or belongs to another question           | 409 `STALE_VERSION`                                                |
| Too many requests                                                | 429 `RATE_LIMITED`                                                 |
| The provider fails or its daily quota is used up                 | 503 `PROVIDER_UNAVAILABLE`. Never an invented answer               |
| `invalid_dataset`, or a plan of the server that does not fit     | 500 `INTERNAL_ERROR`, logged by code only                          |

```ts
import { DatasetError } from "./dataset.js";

/** Only what `runQueryAgent` can throw. Other codes went to the model, which has corrected them or declined. */
export const statusOf = (error: DatasetError) =>
  error.code === "not_available" ? ("NOT_FOUND" as const) : ("INTERNAL_ERROR" as const);
```

Existing codes are enough, so `ERROR_STATUS` does not change.

## 7. Privacy

| Goes to Gemini                                                            | Stays on the server                                                      |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Names and types of the fields that the person may use                     | Records, results, evidence and numbers of records                        |
| Values of categories, and the first and last day, only of `public` fields | Values of all other fields, and any that look like contact details       |
| Which currencies a field has, and that some values are missing            | Tenant, user, role, policy, dataset ID and version                       |
| What the person wrote, without email addresses and long numbers           | Email addresses, phone and ID numbers in it: replaced by `known-value-1` |
| The previous plan, with texts of fields that are not public replaced      | The choices of a `value_question`, and which was picked                  |

What remains, and has to be told to people or accepted by the team:

- **Names of people and companies that somebody types are sent.** The code cannot recognize names reliably. So are amounts, addresses and anything else in
  the text, and numbers with fewer than 8 digits.
- **Names of fields are sent**, also if a column is named after a person. Rename such a column before importing it.
- **A wrong `public` sends values.** Only contact details are caught.
- On Google's free tier, what is sent can be used to improve its products. Check the terms of the plan in use before real data is imported.
- Values of a field with more than 20 different ones are neither sent nor offered. A person has to write them as they are in the table.
