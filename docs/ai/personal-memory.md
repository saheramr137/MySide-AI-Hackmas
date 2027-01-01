# What MySide knows about a person, and the page that it makes of it

Tasks 2N and 2P, 2027-01-01. **Not merged or deployed. No real model has been asked with it yet.** The code is in `apps/api/src/modules/focus` and `apps/web/src/features/focus`, and the demonstration in [docs/demo](../demo/README.md).

Somebody says what matters to them, or chooses it from a form. MySide says what it understood and what would change. They can change it, try it once, or keep it, and the page of their data arranges itself around it: how far their target is, which records are over their limit, what changed since the
last month and since the last file.

```text
words   -> statement.ts (rules, English), or the model with the tool `remember`   what was understood, among the columns of this table
form    -> POST /datasets/:id/focus/propose                                        the same, without words
        -> a proposal: what it says, what it changes, whether the period is complete
        -> /preview   "Just this time"        the page as it would be. Nothing is stored
        -> /confirm   "Remember and apply"    table focus_items, for this person and this dataset
GET /datasets/:id/focus -> pages.ts -> desk.ts (one reading of the table) -> briefing, goal, compare, exceptions, timeline; layout and first finding
POST …/focus/explore    -> the same desk: another target or limit, another baseline, the records behind a number. Nothing is stored
```

| What can be remembered                                                               | For            | What it changes                                                                                          |
| ------------------------------------------------------------------------------------ | -------------- | -------------------------------------------------------------------------------------------------------- |
| What matters, the most important first                                               | One dataset    | The amounts, pictures and observations. "The best" means the best by this                                |
| A target or a limit, for a named, the latest or the latest complete period           | One dataset    | Goal, the first finding, and whether a change is a risk or an opportunity                                |
| A rule for single records: "over four days, by source"                               | One dataset    | Exceptions, with those that have no value on their own                                                   |
| What they call a column: "delivery duration" for "Days"                              | One dataset    | Their words are understood, and used in what MySide says                                                 |
| Up to which day all records are there                                                | One dataset    | Whether a result is final or "so far"                                                                    |
| By what they look at it, a default view, an answer to begin with, an answer to watch | One dataset    | The division, the composition, what stands first, and what is calculated again with a new file           |
| Charts or tables, short or detailed answers                                          | All their data | The order of the page, the first display, and how much an answer says. What is missing is never left out |

## Rules

- **Nothing before a yes.** A proposal is stored in the conversation only, counts once, belongs to one version of the data, and is given up when something else is asked. Each part can be changed or taken out.
- **One person's alone.** Every query names the workspace and the person. It goes with the dataset and with the person. "Forget everything" asks first what is meant, and leaves data, kept views and team records.
- **Access is decided each time,** for the page, the preview, each "what if" and the records behind a number. A rule gives nobody access, and one that cannot be used any more says why and shows nothing old.
- **Only a person can say that a period is complete.** Neither the last record nor the clock can. Until then a result is "so far", without a word about reaching or missing. If a later file has fewer records up to that day, it is asked again.
- **A named month stays that month.** Another amount does not let go of it. "The latest month" and "the latest complete month" move with the data, and the second only to one that was confirmed.
- **Since the file before and since the month before are two things,** and never one sentence. The first is calculated now from both versions with the access of now. Only whoever had the earlier version, or owns the data, is shown it.
- **Watching is no background work.** It is looked at when the page is opened. Seen once, it is not called new again. Changing the rule begins the comparison anew and says so. Stopping keeps the rule, the data and the result.
- **The unit belongs to the rule.** "300 EGP" says nothing once the column is in dollars. It is hidden until the person saves it again or forgets it. Amounts in several currencies have no target.
- **Every number comes from the engine,** or from it by adding, subtracting and dividing exact numbers. "Why this?" has the rule, file, version, period, what was left out, and the calculation. A change from zero has no percentage. A group without records is not zero.
- **No reasons, forecasts or advice.** A risk or an opportunity needs a target or a limit: no column says whether its amounts are earned or spent.
- **The model only understands.** It gets names of columns and what somebody calls them, and no amount, limit or month. A column, amount, month or word that the person has not said is dropped.
- **No words of any trade.** The reader knows English words for caring, aiming, flagging, periods and views. Everything else is a name of a column, or is asked about.

## The six compositions

`layout` in `FocusResponse` says which fit this data and why, and why the others do not. `?view=` in the address holds the open one, so Back, a reload and a link lead to it. Opening one sends no question and asks no model.

| View       | There if                                              | Leads with                           | What can be done in it                                      |
| ---------- | ----------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| Briefing   | Something was confirmed                               | The first finding, as one sentence   | Open what it rests on, or the biggest change                |
| Goal       | A target or limit with an amount in its period        | How much of it, and what is missing  | Try another target; the parts and the records behind each   |
| Compare    | An earlier period or file, and something to divide by | Before, after, and the difference    | Another baseline, division or amount; the records of a line |
| Exceptions | A rule for records                                    | How many of those with a known value | Try another limit; the records, also those without a value  |
| Timeline   | At least three periods with a value                   | The chosen period                    | Choose any period, also an empty one; another amount        |
| Records    | At least one column that may be listed                | The records themselves               | Sort, open one, go on to the next, change the spacing       |

Somebody who only watches records begins with Exceptions, everybody else with the Briefing, unless they have chosen a default view. If that is not possible any more, the page says so and shows one that is.

## Limits

- The reader without a model knows English. Arabic needs the model; the pages and the form are in both languages.
- "Revenue" finds a column "Revenue (EGP)", and not "Net Sales". For that it needs the model, or the person picks.
- One column of days decides about periods: the first that can be read when a rule is made. It stays with that rule.
- A plain number that repeats for each thing in every period can be an amount or a level. It is added up, and the proposal says so.
- The records view lists up to 200 records and 20 columns, and says how many there are.

## Evidence

2027-01-01, on Windows, with stand-ins for every provider:

- `tests/focus`: 147 tests. Two people who registered on their own, with the same file, through the real sign-in code; replaced files; a garden, walks and a clinic in place of money; changed units, lost columns, shared and withdrawn access, totals only; 5,000 records that add up to 27,500 minutes.
- `private-journey.spec.ts`, `personal-briefing.spec.ts`, `visitor-demo.spec.ts`: the same through the screens, with the phone, both languages and accessibility.
- Found by these tests and repaired: "over four days" was read as 96 hours, a target with a second wish in its sentence was dropped in silence, and a column called "Amount" had no target.
- With a real model: **nothing yet.** `npm run agent:focus` in `apps/api` shows which sentences would go to it, and asks it with `--live`.
