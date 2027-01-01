# What MySide knows about a person, and the page that it makes of it

Tasks 2N and 2P, 2027-01-01. **Not merged or deployed.** With the real Gemini: [what came of it](#evidence). The code is in `apps/api/src/modules/focus` and `apps/web/src/features/focus`, and the demonstration in [docs/demo](../demo/README.md).

Somebody says what matters to them, or chooses it from a form. MySide says what it understood and what would change. They can change it, try it once, or keep it, and the page of their data arranges itself around it: how far their target is, which records are over their limit, what changed since the
last month and since the last file.

```text
words   -> statement.ts (rules, English), or the model with the tool `remember`   what was understood, among the columns of this table, and what was not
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
| A situation: "when I present to the board, use charts and short answers"             | One dataset    | Only then: the view, the division, charts or tables, the length of answers. Otherwise nothing            |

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
- **Nothing is lost in silence.** The model goes through the text piece by piece and says for each what it is, with the person's own words (`for-model.ts`). The code looks whether every thought is in a part, and asks once more for what is missing. What is still
  missing then stands on the card as "Not included", in the person's words (`leftOut`). The rules do the same for what they pass over. If one thing was said in two ways, the card says which one counts.
- **Forgetting has to be asked for.** "Clear" in "clear charts", "drop below my target" and "reset my target to 350" are no such request (`forgotten` in `statement.ts`). If a model takes them for one, nothing is offered to be forgotten. Everything is meant only if somebody says so:
  "forget what I told you about my target" is the target.
- **A guess is told.** "I took “revenue” for Net Sales", and with the other column if a word is in the names of two.
- **Beside a question, a wish waits.** An answer about the data says what somebody has told about themselves in the same breath and what was not remembered.
- **No words of any trade.** The reader knows English words for caring, aiming, flagging, periods and views. Everything else is a name of a column, or is asked about.

## Situations

"When I present to the management board, open the comparison and use short answers" holds only then. Who later says "I'm meeting the directors in an hour" gets that page and such answers, for now, with the reason and a way back (`situations.ts`). Nothing is stored by it, and no number changes.

1. **Is a situation spoken of at all?** `situationSaid` takes only what somebody says about themselves ("I have a board meeting") or about who it is for ("for the board"), and never a word that names something in the table. Questions about data stay questions.
2. **Which one is it?** The same words are found here. For other words there is the [search copy](../contracts.md#search-copy-of-memory), if the person has allowed it: what leaves are phrases of a public list, and what comes back is checked against SQLite.
3. **Is it sure?** Every text is near to something, so a score alone says nothing. The best one has to stand out from the others (`RULES`). If two come close, the person is asked. If none does, everything stays as usual.

Measured on 2027-01-01 with the real index and 136 made-up sentences of six made-up people, in English and Arabic, of which 90 speak of one of their situations: 75 found, 1 asked back with the right one among the two, 14 not found, and 1 of the other 46 taken for one that it is not. The limits were chosen with two of the six people, and the list of phrases was improved after the first four.

## What is worth a closer look

The first sentence of the page says how the target or the rule stands. Beside it stands one thing that this sentence does not say, with the reason and a question that has been answered before it is offered (`insights.ts`, `briefing.insight`). "What should I pay attention to?" begins with it.

- **Candidates** are calculated, never written: where exceptions come together, what rose or fell most, several periods in a row, how two amounts go together, one line with half of everything, and many records without a value.
- **The order** comes from parts of one: how much the person has spoken of it (a target or a rule, a named amount, neither), whether it goes against what they want, how large it is among its own kind, and how much of it is known. Amounts of different units are never weighed against each other, and no name of a column counts. If nothing reaches `ENOUGH`, nothing is called worth a look.
- **Rate and share are two things.** A line can have 60% of all exceptions because it has 60% of the records. It is called a concentration only if its part of the exceptions is clearly larger than its part of the records, and both numbers are said, with the rate of everybody else.
- **A total can hide a fall.** What moved against the whole is said with what the whole has done.
- **Who made the difference** (`datasets/drivers.ts`) is the line that moved most in the direction of the whole, with what moved most against it. An answer that compares lines begins with it, written and spoken, also when somebody likes short answers. Averages have no such part.
- **The next questions** lead into the line that the answer names first, begin with what the person looks at, and leave out what was just asked.
- No cause is named: the numbers say where, and not why.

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
- A model can still leave something out. Then the card says what, and the person has to say it again. Whether something was left out is found by names of columns, amounts and words for charts, tables and the length of answers. In a language
  other than English, a column that is called by another name can only be missed if the model quotes none of the words around it.
- "Show me all cases over four days" is taken for a question about now, and not for a rule to keep.
- One column of days decides about periods: the first that can be read when a rule is made. It stays with that rule.
- A plain number that repeats for each thing in every period can be an amount or a level. It is added up, and the proposal says so.
- The records view lists up to 200 records and 20 columns, and says how many there are.

## Evidence

2027-01-01, on Windows, with stand-ins for every provider:

- `tests/focus`: 147 tests. Two people who registered on their own, with the same file, through the real sign-in code; replaced files; a garden, walks and a clinic in place of money; changed units, lost columns, shared and withdrawn access, totals only; 5,000 records that add up to 27,500 minutes.
- `private-journey.spec.ts`, `personal-briefing.spec.ts`, `visitor-demo.spec.ts`: the same through the screens, with the phone, both languages and accessibility.
- Found by these tests and repaired: "over four days" was read as 96 hours, a target with a second wish in its sentence was dropped in silence, and a column called "Amount" had no target.
- With the real Gemini, 2027-01-01: [root causes and numbers](progress.md#long-sentences-orders-by-name-and-nothing-lost-in-silence). `npm run agent:focus` in `apps/api` shows which sentences would go to it, and asks it with `--live`.
