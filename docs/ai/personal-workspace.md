# A personal workspace for any table

For the API and Web areas. MySide is for one person first: somebody brings a table from any kind of work, sees what is in it, asks about it, and keeps the views
that help. A team is an option, not a condition, and no line of work is the default.

The rules exist in `apps/api/src/modules/datasets`, on top of the engine of PR #57. The routes and pages that use
them are in [datasets](../api/datasets.md). [Needed from others](#needed-from-others) is what was proposed before they existed.

| File            | What it does                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `discovery.ts`  | `discover(access)`: suggested questions, a first overview, and what somebody has to confirm first            |
| `phrasing.ts`   | Words for them in English and Egyptian Arabic, and which names of columns can stand in a sentence            |
| `display.ts`    | `displaysFor(plan, result)`: table, figure, bars or line, whichever say nothing wrong. The best one is first |
| `saved-view.ts` | `keepView` and `openView`: a plan that one person can open again without a model                             |

No model takes part in any of this, and none of it knows a kind of work. `tests/datasets/workspaces.ts` has eight: expenses, freelance projects, marketing,
recruitment, logistics, appointments, homes and software issues. A ninth is a table in that file, and nothing else.

## Suggested questions and the first overview

`discover` looks at the types of the columns, at what this person may do with them, and at what has been confirmed. It asks the engine each question before it offers it, so
each has an answer, and each result comes with the usual evidence.

| Column                                                      | What is offered                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| Money                                                       | A total. In one currency also for each category or month, and the highest |
| Money in several currencies                                 | One total for each currency. Never added, compared or drawn               |
| A number that somebody has confirmed                        | An average, also for each category. Never a total                         |
| Any other number, and percentages                           | In a question only: the lowest and highest                                |
| A date                                                      | Days, months, quarters or years, depending on how far apart they are      |
| Two to twelve categories, or true and false                 | Records for each                                                          |
| Totals only                                                 | The average, for the one allowed division, if the column is confirmed     |
| Unclear, mostly empty, or with a name that cannot be quoted | Nothing. The first kind is in `toConfirm`                                 |

**Why no totals of plain numbers:** nothing in "Rating", "Zone" or "Rooms" says whether they can be added, and a name proves nothing. A person can still ask for any
total in their own words.

**A null overview** means that there is nothing safe to say: fewer than three records, only texts, or everything withheld. The page then shows the table and the question field.

**What it gives away:** names of columns that this person can read, in the questions. Values are only in the results. Both are for this person and never for a model.
A name was written by a stranger, so **a click must not send the text of a question to the model.** It sends the ID, and the server runs the checked plan. This
also costs nothing of the quota.

## Keep this view

A saved view holds a checked plan, what each column in it meant, its owner, and a title with a preferred display. It holds no result and no permission. `openView` decides
everything again:

| It finds                                                                          | Answer                                                                   |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Another owner, organization or dataset, no grant, a deleted dataset, damaged data | `not_available`, always the same                                         |
| A column that is gone, or that this person may not use like this any more         | `fields_not_available`, without saying which of both                     |
| A column with another type, a new currency, or that is read in another way        | `changed`, with the column. Nothing is calculated                        |
| Data with a lower version than when it was kept                                   | `older_data`                                                             |
| Otherwise                                                                         | `ready`: the figures of today, from the records that this person may see |

- **New data is no change.** A new version with columns that mean the same is used at once.
- **The preferred display** never takes part in the calculation. If today's answer cannot be shown like that, another is used with the notice `other_display`, and the preference stays.
- **Days are fixed.** "This month" was turned into days when it was asked. `fixed_days` lets the page say so. Periods that move with today are not built.
- **After `changed`** the person asks again and keeps the new answer. There is no "accept" yet.
- An answer with the limitation `read_as_you_said` cannot be kept until the reading of the column is confirmed in the dataset, because the next person to open it would not have said it.

## Proposed contract

For review by API and Web, and in no package yet. It uses the names of #47.

```ts
import {
  DatasetAnswerSchema,
  DatasetSummarySchema,
  type DatasetQueryRequestSchema,
} from "@myside/contracts";
import { z } from "zod";

const Id = z.string().min(1).max(100);
const Display = z.enum(["table", "kpi", "bar", "line"]);
const Preferred = z.enum(["auto", ...Display.options]);
const Title = z.string().trim().min(1).max(100);

/** GET /api/datasets/:id/discovery. In the language of the person. */
export const DiscoveryResponseSchema = z.strictObject({
  dataset: DatasetSummarySchema,
  questions: z.array(z.strictObject({ id: Id, text: z.string() })),
  overview: z
    .array(
      z.strictObject({
        id: Id,
        title: z.string(),
        displays: z.array(Display).min(1),
        answer: DatasetAnswerSchema,
      }),
    )
    .nullable(),
  toConfirm: z.array(
    z.strictObject({
      field: z.string(),
      kind: z.enum(["date_order", "decimal_mark", "quantity_or_identifier", "currency_symbol"]),
      options: z.array(z.string()),
    }),
  ),
});

/** One more form of `DatasetQueryRequest`. The server finds the plan, and STALE_VERSION if the data has changed. */
export const SuggestionRequestSchema = z.strictObject({
  datasetId: Id,
  suggestionId: Id,
  conversationId: Id.optional(),
});
export type QueryRequest =
  z.infer<typeof DatasetQueryRequestSchema> | z.infer<typeof SuggestionRequestSchema>;

/** POST /api/saved-views. Keeps the last answer of the conversation. A plan or a result is refused. */
export const KeepViewRequestSchema = z.strictObject({
  actionId: Id,
  conversationId: Id,
  title: Title,
  display: Preferred,
});

/** GET /api/saved-views, and PATCH /api/saved-views/:id with `version`, `title` and `display`. */
export const SavedViewSummarySchema = z.strictObject({
  id: Id,
  version: z.int().positive(),
  datasetId: Id,
  title: Title,
  display: Preferred,
});

/** GET /api/saved-views/:id. `not_available` is the usual NOT_FOUND. */
export const OpenedViewSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ready"),
    view: SavedViewSummarySchema,
    display: Display,
    displays: z.array(Display).min(1),
    notices: z.array(z.enum(["fixed_days", "other_display"])),
    answer: DatasetAnswerSchema,
  }),
  z.strictObject({ status: z.literal("fields_not_available"), fields: z.array(z.string()) }),
  z.strictObject({
    status: z.literal("changed"),
    fields: z.array(
      z.strictObject({ name: z.string(), change: z.enum(["type", "reading", "currency"]) }),
    ),
  }),
  z.strictObject({ status: z.literal("older_data") }),
]);
```

## Needed from others

**Agreement first:** the contract above (API and Web), and the owner of a personal space (API). Nobody should build on either before that.

| What                          | API                                                                                                                                                                                                                       | Web                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| A space of one's own          | **Built on 2026-12-31:** a tenant for each person, made at the first sign-in, without an organization or an invitation ([rules](../contracts.md#rules)). Orders and tasks still have none, and are refused there          | A first page that asks for a file or offers examples, and never for a team                                                             |
| Whose file it is              | #48 grants an import to the **role** `owner`, so every owner sees it. Personal first means `{ to: { userId } }`                                                                                                           | Say "only you" after an import                                                                                                         |
| Deleting a dataset            | One transaction: all versions, conversations, open imports and saved views. Then 404, as if it had never been there                                                                                                       | A confirmation that names what goes with it                                                                                            |
| Confirming a column at import | `money` with a currency, and the decimal mark, in `ColumnReadingSchema` and `READINGS`. The engine takes `{ type: "money", currency: "USD", decimal: "point" }`                                                           | A choice where `toConfirm` has the column. Also after the import, as a new version                                                     |
| Discovery                     | The route, and the ID of a suggestion in `POST /api/datasets/query`. No call to the model, and no count in its budget. Keep the plan in the conversation, but not the text, because a name in it is a stranger's          | The overview above the table. Instead of the questions that are written for the five examples, and that an imported file does not have |
| Saved views                   | A table with `SavedView` as JSON, by tenant and person, in the database version that #48 takes. Calls `keepView` with the plan of the conversation, and `openView` with a fresh policy each time. A limit for each person | "Keep this view" at an answer, a list of kept views, and the five answers above                                                        |
| Choosing a display            | Passes `displays` on                                                                                                                                                                                                      | Offers only those. `chooseVisual` of #49 stays the choice for `auto` and agrees with the first one                                     |
| First impression              | Nothing                                                                                                                                                                                                                   | Any table first, on the landing page and in the navigation. Orders and batches as one example                                          |
| Working together, optional    | Sharing as a second step: a grant to a role or a person. **The engine refuses somebody who has two grants,** so sharing with "everybody" must not add one for the owner                                                   | "Share", with what others will see                                                                                                     |

The adapter of `docs/api/datasets.md` in #48 needs `toAnalysed` for these answers too. `operationOf` gives the operation, and the limitation `only_records_you_may_see` always belongs to it.

## Limits

- A choice between several columns of one kind goes to the first in the file. Nobody has said which matters most.
- The first and last month can be incomplete, and a month without records is a gap, not a zero.
- A price for one unit, and a balance over several days, are left out of the sums if the records show that they are such ([how](progress.md#named-amounts-balances-and-the-owners-own-file)). Any other money is added, and the title says
  "Total", and not that the total is useful.
- If a column has totals only, a changed currency is seen in the unit of the answer, but is not reported as a change.
- `discover` reads the whole table each time. For the largest file that #48 accepts, see [progress](progress.md#ms-d02-09--personal-workspace). The result can be kept for one person, version and policy.
- The Arabic is Egyptian, while the interface of the Web area is in standard Arabic. No person has judged the wording yet.
