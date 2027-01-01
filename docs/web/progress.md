# Web and workspace progress

**Next:** nothing that can be done here alone. What needs real accounts, devices or people: [integration plan](../INTEGRATION.md#what-is-left).
Everything of this area is on `main`. The sections below were written while the work was on branches.

| Task      | Status      | What is left                         |
| --------- | ----------- | ------------------------------------ |
| MS-00     | Verified    |                                      |
| MS-D01-01 | Verified    |                                      |
| MS-D01-02 | Verified    |                                      |
| MS-D01-03 | Verified    |                                      |
| MS-D01-04 | Verified    |                                      |
| MS-D01-05 | Implemented | A person's pass with a screen reader |
| MS-D01-06 | Implemented | The recorded demonstration           |

> **Older words.** Entries before 2026-12-31 use the words of the versions they describe, and quote what was really asked: the demonstration was then set in a bakery, with a baker, trays, cookies
> and an oven. Today these are a team operator, batches, units and a batch capacity: [what changed](#no-line-of-work-is-the-default).

## A page for a situation, and pictures of what stands out

2027-01-01 (MS-D02-11), on top of `9e5d67f`. **Not merged or deployed.** [What the agent does](../ai/progress.md#situations-insights-and-who-made-the-difference).

- **A page for a situation.** `?now=` in the address holds it, so Back, a reload and a link lead to it. A frame above the page says which situation it follows and leads back to the usual one. "What I remember" has the situations, what can be changed about them, and "Use it now".
- **"Worth a closer look"** stands once on the briefing, with its reason and the two ways into it. The first page says it as well.
- **Exceptions** have the rate of each line and its share of all of them, and say where they come together.
- **Compare** draws the way from one total to the other. Where the changes are too small to see beside the totals, there is no picture, and the sentence stays.
- **Two divisions** are a grid with the exact number in every place.
- What has just been answered is not offered again beside what the answer itself offers.
- An animation that another one ends is no error in the console any more.
- Checked in both languages and themes, from 320 to 1440 px, with axe, in the browser tests.

## A scale that stands still, and words that stay whole

2027-01-01 (MS-D02-11), on top of `3fa37e9`. **Not merged or deployed.** Found while the demonstration was filmed. [What changed in the agent](../ai/progress.md#long-sentences-orders-by-name-and-nothing-lost-in-silence).

- **Another target ran away under the hand.** The end of the scale was twice the amount that was being tried, so every pause while pulling carried it further: on the way to 350 it stood at 380. The scale now keeps its end from the first step on
  (`TryAmount`), for targets and limits. An amount that is typed, or asked for in words, makes room behind it.
- **The card before something is remembered** says what it does not include, in the person's own words.
- **Words in tables were cut in two** in narrow columns. Now a column is as wide as its longest word, and the table scrolls in its own box.
- **Rounded results** had six digits after the point, and the sentence beside them two. Both have two now. Exact results are not shortened.
- Three sentences read better: "Records without a value in Days", "the same for both", and "has risen 2 months in a row, up to November 2026", which seemed to contradict the open month above it.
- Each of these has a test that fails with the code of before, the first three also in a browser, where a real mouse pulls the scale.
- A complete run passed: every part of `npm run check`, with 268 contract, 3,837 API and 242 web tests, and all 486 browser tests.

## Six views, a first page with an agent, and what MySide remembers

2027-01-01, task 2P (MS-D02-11). **Not merged or deployed.** [How it works](../ai/personal-memory.md), and the [rules for the views](design-system.md#the-six-compositions).

- Briefing, Goal, Compare, Exceptions, Timeline and Records are in `features/focus/views`. "Change view" offers those that fit, and says why the others do not. The open one is in the address. Back leads to the same place and control.
- The first page has the agent, "My Side" with the first finding of the data that somebody has spoken of last, and for an empty account three things to begin with.
- "What I remember" (`/memory`) is a page of its own, in the sidebar, the search, the bar on phones, beside the agent and in "Why this?".
- Orders and tasks stand under "Team workspace" in the sidebar, the search, the first page and the bar on phones, for people who may see them.
- Seen at 1440, 390 and 320 px, in both themes and both languages. Accessibility is checked for all six views and both new pages.
- A complete run passed: `npm run check` with 268 contract, 3,710 API and 219 web tests, and all 480 browser tests. The last look at the pictures then
  found three blemishes: an empty tile, a place kept on the first page of an empty account, and a suggested question that nobody would ask. Repeated runs found two
  rare faults of the focus: it was lost when somebody went back at once, and the title took it from somebody who was writing the next request while a view was being
  kept. All five are corrected, each with a test that fails without it.

## A page for each person

2027-01-01, task 2N (MS-D02-11). **Not merged or deployed.** [How it works](../ai/personal-memory.md).

- `features/focus`: the briefing, the card that asks before anything is remembered, the list of what is known with "Change" and "Forget" (also in the settings), the invitation for somebody new, and the briefing on the first page.
- "For you" and "Standard" stand above the page, so that nobody loses the overview that everybody has.
- The agent's suggestions follow what matters to the person. The message box is there without a model too, because this needs none.
- Checked in English, light and dark, and in Arabic at 1440, 1024, 390 and 320 px: no finding of axe, and nothing scrolls sideways.
- Beside the microphone stands the language that somebody speaks (task 2M).

## Speaking and listening, completed

2027-01-01, task 2K (MS-D02-11), on top of `feature/ms-d02-11-release-candidate`. **Not merged or deployed.** What may be heard, and by which voice: [voice intelligence](../ai/voice-intelligence.md#in-the-app).

- **"Stop" stops.** With a real click, it did not: the button became "Send" under the pointer, and the browser pressed that. So stopping a question asked it a second time, and that had been so since the two buttons share a
  place. Found by a new browser test. They are two buttons now.
- **Turning a recording into text can be stopped,** and what was typed stays. Before, one had to wait.
- **A recording ends what is being read,** and "Listen" waits until it is over. MySide would otherwise hear itself.
- **An answer is heard in its own language,** not in that of the page. In the settings this is "Same as the answer".
- **What somebody has imported** can be read by a voice of their device after a press. If there is none, the page says why.
- A microphone from which the browser cannot record is released, a voice that never begins is given up, and a voice that has gone is not replaced by whichever the browser likes.

Evidence: `speech.test.tsx`, `agent.test.tsx`, `speech.spec.ts` and `data-questions.spec.ts`, with stand-ins for the providers, and 20 rules broken on purpose. **Not tested:** a real microphone, a real provider, and how anything sounds.

## The answer itself, instead of a pointer to it

2026-12-31, task 2J (MS-D02-11), on top of `feature/ms-d02-11-release-candidate`. **Not merged or deployed.** What the agent says and checks: [AI progress](../ai/progress.md#answers-in-words-and-plans-with-a-reason).

- **The agent answers in sentences** (`AnswerWords`), in the language of the question, also if the page is in the other one. It no longer says "The answer is in your workspace." Notes about what is missing stand apart
  with their own sign. Where the agent is out of sight, on a phone or put away, the first sentences stand above the answer on the page.
- **"Go on from here"** offers up to three questions that follow from the answer. The first suggestions stay below them.
- **A chart shows what the lines are ranked by.** Before, it drew the first result, whatever decided about the order. "Show in the chart" chooses another one, and then a line says by what the lines are still ranked. The table
  marks the ranked column with an arrow and `aria-sort`, and the column that is drawn with a sign.
- **Results have names of the data:** "Total Profit" instead of the name that a model had given it (`total_profit`).
- An older answer in the conversation can be shown again, and the panel stops at the beginning of the newest question.

Evidence: `data-answers.spec.ts` (four tests, in both ways of serving), `datasets.test.tsx`, `data-page.test.tsx`. One line of an existing browser test had to change: it looked for "5,435.70 EUR" anywhere on the page, and the
agent now says this as well, so it looks for the figure alone.

Task 2J.1, 2027-01-01: a warning in both languages for amounts that were added up over several moments, such as a balance. In `data-questions.spec.ts` the scripted model had answered "Leads for each channel" with the
sum of the money spent. The server now refuses that ([why](../ai/progress.md#named-amounts-balances-and-the-owners-own-file)), so the script adds up the leads, and the test also checks the number.

## An account for anyone

2026-12-31, task 2I.4 (MS-D02-11), on top of `feature/ms-d02-11-release-candidate`. **Not merged or deployed.** The server's side: [registration without an invitation](../api/progress.md#registration-without-an-invitation).

- The sign-in page says whether an invitation is needed, as the server tells it, and that the new workspace is empty and private. It explains two more reasons why somebody cannot come in: an address
  that is not confirmed, and no room for new accounts. In English and Arabic.
- The introduction of the landing page says that MySide is for individuals and teams. Its design, its animations and the price have not changed.

Evidence: `account-entry.test.tsx`, and `new-account.spec.ts` with and without an invitation, in both languages, from the landing page to a kept view, with the check for accessibility and widths from 320 to 1280.

## No line of work is the default

2026-12-31, task 2I.3 (MS-D02-11), on `feature/ms-d02-11-release-candidate`. Not merged or deployed. The project owner decided that the bakery is no example any more, anywhere: [product](../product.md).

| Part                                                                                   | Evidence                                                                         |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Every text in English and Arabic: units, batches, capacity, deadlines, "Team operator" | `neutral-words.test.ts` reads all of them, and the older words fail it           |
| Every suggested request is understood, also without a model                            | `neutral-words.test.ts` asks the server's own rules                              |
| Landing page, accounts, demonstration and orders, in both languages                    | `neutral-words.spec.ts`: words, names for screen readers, direction, no overflow |
| A new account has nothing: no example, person, order, view, memory or preference       | `neutral-words.spec.ts`, `new-account.spec.ts`                                   |
| What a person imports keeps its words, also if they are about baking                   | `neutral-words.spec.ts`, and `neutral-accounts.test.ts` for the stored file      |
| `/bakery` leads to `/`, and nothing behind it in the address is used                   | `landing.spec.ts`, `neutral-accounts.test.ts`                                    |
| The pot in two places of the workspace became a checked parcel and a checked list      | By eye, in both themes. No photograph or drawing showed anything of a bakery     |

Names in the code, the API and stored data that stay as they were: [older names](../contracts.md#older-names). **For the project owner:** the pilot price is still "per location, per month",
which fits shops better than people. The words of the price were not changed.

`npm run check` passed (contracts 265, API 3,093 with 1 skipped outside Linux, web 164), and the browser tests in both ways of serving (406), with the pinned Chromium. Ten rules broken on purpose, such as an old word in a text, a
missing redirect or a role that gets more: each made a test fail. By eye: every page before and after in both languages, on a phone and in the dark theme.
**Not tested:** a real model or voice with the new words, a screen reader, Safari and Firefox.

## Creating an account

2026-12-31, task 2I.2 (MS-D02-11), on `feature/ms-d02-11-release-candidate`. Not merged or deployed. Where the server offers it, the sign-in page has "Create an account", which leads to the hosted
page. Nobody types a password here. An account without data sees the import and no examples, and an owner without orders reads "No orders yet." and no longer "Everything is baked." Evidence:
`account-entry.test.tsx`, `many-orders.test.tsx` and `new-account.spec.ts`, with the check for accessibility and widths from 320 to 1280 in both languages.

## The application, redesigned, with a voice

2026-12-31, in a copy of `local/ms-d02-11-integration-hardening`, for the owner's review. Not merged or deployed. The landing page is unchanged. The idea and
the rules: [design system](design-system.md).

| Part                                                                                      | Evidence                                                                         |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Every page, sign-in, the agent, the sheets and the states of loading, nothing and failure | All browser tests in both themes and languages, and 208 pictures of rare states  |
| Asking, previewing, deciding and "in use" cannot be mistaken for each other               | `proposal.spec.ts`, `workspace.spec.ts`, and by eye                              |
| Search and commands (Ctrl K), a sidebar with kept views and one's own data                | `shell.spec.ts`                                                                  |
| One key for two children: a version and a turn with the same number                       | `data-page.test.tsx`: React's warning is reproduced with the earlier keys        |
| Listen, stop, silence with a reason, failure of a provider, settings, reading on its own  | `speech.test.tsx`, `speech.spec.ts`; voices of Windows in both languages, silent |
| Plain numbers are added up once somebody says that they can be                            | `personal-workspace.spec.ts`, in English and in Arabic on a phone                |
| A kept view gets another name, and is where the next question begins                      | `personal-workspace.spec.ts`, `data-questions.spec.ts`                           |

| Check on the finished state, run part by part                             | Result                                                                                                                                                   |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format, lint, types and build                                             | Passed                                                                                                                                                   |
| Contract, API and web tests                                               | 265, 2,287 (1 skipped outside Linux) and 132 passed                                                                                                      |
| Browser tests against the build, in Chromium 161 and in Chrome 159        | 185 of 185 in each                                                                                                                                       |
| Browser tests against the development server, in Chromium 161             | 181 of 185 beside lint and types: four landing pages took longer than 5 s to build. Alone, all 32 landing tests passed                                   |
| Eight journeys by script in Chrome, from the landing page to deleted data | No message in the console, no failed request, and nothing left the computer                                                                              |
| Contrast of 2,998 lines of text on 80 screens, with what is behind them   | All meet WCAG AA. One label was half under the bar that floats on a phone                                                                                |
| The landing page beside the approved one, in 4 windows                    | The same words and heights. At most 2 points of a picture differ                                                                                         |
| A dataset opened directly, desktop and phone, before and now              | What jumps while it loads (CLS): 0.56 and 0.32 before, 0 now. The largest part of the page is there after 0.96 and 3.38 s, and was after 0.80 and 3.10 s |

The last look at the pictures found three things on phones, now corrected and held by tests in `stability.spec.ts` and `proposal.spec.ts`: the header of the page covered the first line
of a preview and the title of a new answer, and the columns of a table jumped down when its overview came.

Two API tests failed once while three sets of tests ran at the same time, and never again alone. Which ones was not recorded.

Known limits: the owner has not seen the application yet. Nobody has used it with a screen reader or a real phone. Voices of providers were only tried with
stand-ins. What a person prefers for the voice stays in one browser.

## The landing page, redesigned

2026-12-30, in a copy of `local/ms-d02-11-integration-hardening`, for the owner's review. Not merged or deployed. It takes the place of the page in the
next section, from the header to the footer. Sign-in keeps its scene. The idea and the rules: [design system](design-system.md#public-pages).

After a first review it was refined: smaller titles, a shorter page, one message where lines were crossed out, larger text in the examples, all roles in sight on
a phone, and the profiles on X and Instagram.

| Part                                                                        | Evidence                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| A shadow in the first picture leads to what that person sees                | `landing.spec.ts`. Every name in sight is whole and can be pressed, in 7 windows and both languages |
| Eight roles, each with a question and an answer                             | `role-data.test.ts` asks the real engine the same questions. `landing.spec.ts`: all are whole       |
| A request becomes a proposal and a preview, and only the reader keeps it    | `landing.spec.ts`. The real renderer and the product's words, with prepared tasks                   |
| The steps lead to every part of the example, and quick presses count        | `landing.spec.ts`. What the example says follows the language of the page                           |
| One record in the views of two people, each with what they may see          | `landing.spec.ts`, `role-data.test.ts`. On a phone the two views take turns                         |
| A view that hides urgent work can't be kept                                 | `landing.spec.ts`. Prepared results of the product's rules: 12 of 14 visible, then 14 of 14         |
| Proposed pilot price, questions, ways into the workspace, `/bakery`         | `landing.spec.ts`, `personal-account.spec.ts`, `visitor-demo.spec.ts`. The words of the price stay  |
| The header has a ground as soon as words come under it. The menu on a phone | `landing.spec.ts`. On a phone the header takes over the way into the workspace                      |
| Profiles on X, Instagram and GitHub                                         | `landing.spec.ts`: names and addresses                                                              |
| What starts by itself ends, and with reduced motion nothing moves           | `landing.spec.ts`                                                                                   |
| The opening doesn't wait for the chapters, and a link to one leads to it    | `landing.spec.ts`. If the chapters don't arrive, the page says so: `stability.spec.ts`              |
| English and Arabic, light and dark, from 320 to 1280 px                     | axe and overflow in `landing.spec.ts`. Up to 2560 px measured and looked at by hand                 |

`npm run check` passed, run part by part (contracts 264, API 2,221 with 1 skipped, web 113), and the browser tests in both configurations (324), once with
Chromium 161 and once with Chrome 159, one set after another. Two tests about the sculpture of the earlier page went with it: the views that took turns, and
the picture that followed the reading.

What the review of the pages and the tests found, now corrected and held by tests:

- A link that was pressed while the page was still being drawn could lead too far down. Links now slide only once the page is whole.
- "Accountant" was cut off in windows about 1024 px wide, and on small phones the last name on the shadows reached the edge.
- The header had no ground while the words of the opening went under it.
- After a change of the page's language, the example still said its last sentence in the other one.

One case of the first round is not explained: "a typed question goes on from a suggestion" in `personal-workspace.spec.ts` waited 4 to 9 seconds longer than usual
for its own server in 4 of about 20 runs against the build, always beside another set of tests, and failed in 2 of them. Alone it passed 40 of 40 times, and in
the last round it passed in all four sets. No code of the API or the workspace was changed here.

The page is 10,295 px long in a window of 1440 × 900 (13,143 before it was refined) and 11,950 px at 390 × 844 (14,017).

First visit with an empty cache, on the production build and one Windows 11 machine:

| Measure                                                     | Earlier page   | This page      |
| ----------------------------------------------------------- | -------------- | -------------- |
| Lighthouse performance and accessibility, phone (simulated) | 98 to 100, 100 | 96 to 97, 100  |
| Lighthouse performance and accessibility, desktop           | 100, 100       | 100, 100       |
| LCP, desktop with 10 Mbit/s                                 | 0.45 s         | 0.54 s         |
| LCP, phone with 1.6 Mbit/s and a 4 times slower CPU         | 1.95 s         | 2.31 s         |
| CLS, at most                                                | 0.019          | 0              |
| Files, desktop and phone                                    | 280 kB         | 711 and 583 kB |
| Work of the processor at rest, desktop                      | 15% of a core  | none           |

The words are there after 1.98 s on that phone, and the picture is what the LCP measures. With the simulated connection of Lighthouse it comes after 2.4 to 2.5 s.
Measured on the same day, the page as it was before the refinement has the same scores and times.

`robots.txt` does not exist, so the server answers with the app's page, and Lighthouse counts that against the page (SEO 92). It was so before.

Not tested: a screen reader, a real phone, Safari and Firefox.

## The original first page and sign-in scene

2026-12-29, on `local/ms-d02-11-integration-hardening`. Not merged or deployed. The project's owner confirmed the landing page of `4f88761` as the approved
design, so it is the first page again.

| Part                                                                             | Evidence                                                                                           |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `/` shows the original landing page. For now `/bakery` shows the same            | `landing.spec.ts`. 232 windows, taken while scrolling, are the same as the original's to the pixel |
| What moves, and what answers a person, is the same                               | 19 parts compared with normal motion: turns, choice, pause, story, steps, links, keyboard, theme   |
| Its ways in lead to `/data`                                                      | `landing.spec.ts`, `personal-account.spec.ts`, `visitor-demo.spec.ts`                              |
| Sign-in shows the original scene, whatever page was asked for, and leads to it   | `people.spec.ts`. With a real account the server always returns to `/data`, as before              |
| The page about one person's own data has no address, and its examples still work | `welcome-page.test.tsx`                                                                            |

`npm run check` passed (contracts 264, API 2,221 with 1 skipped, web 105), and the browser tests in both configurations (276), once with Chromium 161 and once with
Chrome 159. Run at the same time on one computer, the two sets slowed each other down until a few waits ran out, so Chrome's set was run alone.

Sign-in keeps its newer words about accounts and data; only the scene is the original one. The words and examples of the landing page are still the bakery's.

Not tested: a screen reader, a real phone, Safari and Firefox.

## Stability of the workspace

2026-12-29, on `local/ms-d02-11-integration-hardening`. Not merged or deployed. Nothing that worked looks different.

| Part                                                                               | Evidence                                                                                              |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| An answer about a dataset can be left. It ended the app in Chrome 159 and later    | `stability.spec.ts`. An effect returned what `scrollIntoView` returns, which is a promise there       |
| From 1024 px the window never scrolls, only the panels, each on its own            | `stability.spec.ts`, at 1440, 1280 and 1024 px. Hidden texts were placed in the window, not the panel |
| A long conversation stays in its panel, for views and for data                     | `stability.spec.ts`. The first one had the same fault before datasets existed                         |
| A page that fails, or whose files do not arrive, says so and offers two ways on    | `error-page.tsx`, `stability.spec.ts`, with axe, focus, and no technical details                      |
| English and Arabic, desktop, laptop, tablet and phone, compared with the old pages | 88 pairs of pictures. The pages without these faults are the same                                     |

`npm run check` passed (contracts 264, API 2,221 with 1 skipped, web 104), and the browser tests in both configurations (280), once with the browser that
Playwright asks for (Chromium 161) and once with Chrome 159. Earlier runs on this computer used Chromium 148, which hides the first fault.

Left as it is: since it has three links, the rail needs about 505 px of height. In a lower window, or in one of 720 px with text at 150%, the
window still scrolls by the few pixels that the rail lacks.

Not tested: a screen reader, a real phone, Safari and Firefox.

## Orders from a file, and a report

2026-12-28, on `main` since #56, deployed as `e00c55a`, and checked there by a person. How it works: [Box](../api/box.md). The pages were looked at in English and Arabic, light and dark, at 390 and 1280 px, and are tested with axe at 320 and 1280 px.

An import can bring 200 orders at once, so three texts that named every order now name a few and count the rest: new orders, pickups without room on the line, and hidden orders (`many-orders.test.tsx`).

## A warning when new work arrives

2026-12-28, in PR #44, deployed as `afd7fff`. How it works: [contracts](../contracts.md#how-a-view-is-changed).

| Part                                                                                  | Evidence                                                                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A view that hid nothing becomes unsafe, and the baker is told without doing anything  | `urgent-order.spec.ts`, with the order arriving in the owner's tab       |
| Also told on Tasks and Settings, with a way to the orders                             | `urgent-order.spec.ts`                                                   |
| Nothing changes until the safer version is chosen, and the owner's view stays         | `urgent-order.spec.ts`, `review.test.tsx`                                |
| The server repeats the test, refuses old versions, and learns nothing from the choice | `apps/api/tests/order-arrival.test.ts`                                   |
| An order that the line of pickups has no room for is named below it                   | `urgent-order.spec.ts`. On a phone, the third pickup used to be left out |
| Accessible, and fits: English 320 px, Arabic 390 and 1280 px, light and dark          | axe in `urgent-order.spec.ts`, and screens looked at                     |

The new order is made up: a visitor of the demonstration lets it arrive. No real source of orders is connected.

On 2026-12-28, with this branch on `main` at `d75d408`: `npm run check` in parts, and every part passed (contracts 154, API 728 with 1 skipped, web 79), and the browser tests
in both configurations (130). With the real model, through the API on the Sprite: [results](../api/progress.md#live-checks-of-the-open-pull-requests). Not tested: this interface on the Sprite, and a screen reader.

## Demonstrations for visitors

2026-12-28, in PR #43, deployed since `d75d408`. How it works: [architecture](../architecture.md#demonstrations-for-visitors).

| Part                                                                             | Evidence                                                              |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| One click from the landing page, both roles, two tabs, shared records, own views | `visitor-demo.spec.ts`                                                |
| A real account in the same browser is untouched, and ending ends every tab       | `visitor-demo.spec.ts`                                                |
| A role switch that fails leaves the tab as the person it shows                   | `visitor-demo.spec.ts`. It used to send the other role from then on   |
| Accessible, and fits 320 px, in Arabic and English, light and dark               | axe in `visitor-demo.spec.ts`, and screens looked at from 320 to 1440 |
| Apart from other visitors and real accounts, limits, end and clean-up            | `apps/api/tests/visitor-demos.test.ts`                                |

Not tested: the Sprite's proxy and its address header, many visitors at once on a Sprite, and a screen reader.

## Datasets

2026-12-28, on `feature/ms-d03-07-dataset-web`. Not merged or deployed. How it works: [datasets](../api/datasets.md).

| Part                                                                                    | Evidence                                                                                       |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Importing a file, refusals, a new version, what others see, a server without the engine | `data-import.spec.ts`                                                                          |
| The choice of a chart, every digit, currencies, missing values, follow-ups, failures    | `datasets.test.tsx`, with typed fixtures                                                       |
| Asking, going on, choices, voice, hidden fields, a failing model                        | `data-questions.spec.ts`. Skipped here, passed in a copy of both branches with the real engine |
| Accessible, and fits 320 px, in Arabic and English, light and dark                      | axe in both files, and screens looked at from 320 to 1440                                      |

Not tested: a screen reader, a real phone, and how well the model understands questions.

## Memory and the last integration

2026-12-27, with the real API. In the browser tests the network of Gemini and Deepgram is replaced, so they say nothing about understanding.

| Part                                                                          | Evidence                                                      |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Suggestions with Remember and Not now, apart from the view                    | `memory.spec.ts`, also in Arabic on a 320 px phone            |
| What is remembered, and forgetting it, in the settings                        | `memory.spec.ts`: private, gone after a reload                |
| "Only for now", and the way back                                              | `memory.spec.ts`                                              |
| Typed answers continue the question; an outage is shown as one                | `memory.spec.ts`                                              |
| Real sign-in where the server has it, and what to do after a failed one       | `access.spec.ts`. The provider itself is not part of the test |
| Resetting the example records, for owners                                     | `access.spec.ts`                                              |
| A recording becomes text that can be edited; nobody records without a service | `proposal.spec.ts`                                            |

**Found in other browsers.** The suite was run once in WebKit and Firefox. WebKit crashed on phones when a proposal arrived: the records
moved behind the sheet while it closed. Such a change now happens without the movement, with a unit test. After that everything passes in both,
except the test that needs a simulated microphone, which only Chromium has.

**Performance** of the production build with the server's own compression, on one Windows 11 machine at its local address:

| Page                       | Lighthouse performance, accessibility | LCP              | CLS   |
| -------------------------- | ------------------------------------- | ---------------- | ----- |
| Landing, desktop           | 100, 100                              | 0.2 s            | 0.009 |
| Landing, phone (simulated) | 99, 100                               | 1.8 s            | 0     |
| Sign-in, phone (simulated) | 96, 100                               | **2.6 to 2.8 s** | 0     |

The sign-in page still misses the 2.5 s target, because the app's code has to arrive first. It was improved by asking for the workspace's files and
the session together with the main script (`vite-preload.ts`, `index.html`). Three runs each, with real sign-in configured and never contacted:

| LCP of the sign-in page on a phone      | Before       | After        |
| --------------------------------------- | ------------ | ------------ |
| Simulated by Lighthouse                 | 2.8 to 2.9 s | 2.6 to 2.8 s |
| With the slow connection really applied | 4.0 to 4.1 s | 2.9 to 3.2 s |

What remains is mostly React, the router and the schemas. Preloading `/api/me` as a link was tried and left out: WebKit sent it twice. The
deployed address has not been measured.

## MS-D01-04, 05, 06 — Integration

On `feature/ms-d01-04-workspace-integration`, stacked on the draft services in PR #8 (2026-12-27).
Not merged, so none of these tasks is complete.

| Scenario | Evidence, on the integration branch                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1, A7   | API tests against the hand-written trays                                                                                                                                                                                             |
| A2, A3   | Browser: the baker records a tray and the owner sees it; a retry after a lost answer counts once                                                                                                                                     |
| A4 to A6 | Browser: 12 of 14 visible, no way to keep it, a safer version with 14, and unchanged orders on cancel                                                                                                                                |
| A8       | Browser: the owner's view stays the same. API tests for isolation                                                                                                                                                                    |
| A9       | Partly. API test that the interpreter gets no customer or payment data. No model exists to test                                                                                                                                      |
| A10      | Browser: a preview of changed orders must be made again. API tests for stale versions                                                                                                                                                |
| A11      | Browser: tasks and orders through one renderer                                                                                                                                                                                       |
| A12      | Browser and unit tests: microphone, failed and lost requests, unknown components                                                                                                                                                     |
| A13      | Browser: both languages, themes and sizes, with axe on every state                                                                                                                                                                   |
| A14      | In PR #21, not merged. Browser, against the store of PR #20: an oven size is saved, survives a reload, belongs to one person and limits their views; failed and stale saves are handled. On this branch: API tests with a test store |

Settings (2026-12-27): language and theme work. The language is saved for the person, and an oven size is saved only
when they press Save; both are unit-tested against the endpoint's rules. This branch has no store, so its page says it cannot
save. With the store of PR #20 the same page saves, without any change.

Also tested: sign-in, sign-out, an ended session, and nothing of one person shown to the next. Each browser
test starts its own API with a new database, so tests cannot affect each other.

Still to do by a person: a screen reader pass, a physical microphone, browsers other than Chromium, and a
fluent Arabic reader for the wording.

## MS-D01-05 — Public landing page and shared identity

Done 2026-12-27 on `main`. The page at `/` introduces MySide, shows one set of records in three views, walks through
the full-trays risk with the real renderer, and states a proposed pilot price. Its examples are fixtures and are
labelled. The workspace has the same new tokens, with its layout and behavior unchanged. Pages now load separately.

Browser tests cover the page in both languages and themes with axe, 320 px width, the view choice, the risk steps
and reduced motion. Not included: sign-up, because no sign-up flow is agreed.

The living background and the "One source. Every way of working." story followed on 2026-12-27, with no new dependency.
Measured on the production build, on one Windows 11 machine:

| Measure                                   | Desktop  | Mobile, simulated by Lighthouse          |
| ----------------------------------------- | -------- | ---------------------------------------- |
| Lighthouse performance, accessibility     | 100, 100 | **86**, 100. With gzip in front: 99, 100 |
| LCP                                       | 0.3 s    | **3.3 s**. With gzip in front: 1.8 s     |
| CLS                                       | 0.001    | 0.019                                    |
| Frames per second, still and scrolling    | 60, 60   | 60, 55 with a 4 times slower CPU         |
| Slowest interaction tried (not field INP) | 40 ms    | 96 ms with a 4 times slower CPU          |

The mobile target is not met, because the server sends files uncompressed. That is requested from the API area on PR #8.

## MS-D01-05 — Final design polish

Done 2026-12-27 on `main`. No feature, contract or dependency was added.

- **Landing page:** coins no longer touch the captions, in any arrangement or language; captions appear after the coins have
  landed; the threads stay clear of text and controls; headings are smaller and sized per script.
- **Workspace:** a calmer type scale, still light on the canvas, page and brief, a raised current item in the rail, units
  with depth on trays and the pickup line, and one pass of light when a proposal arrives. Phone controls are at least 44 px.
- **Checked by script** on the landing, orders, tasks, risk and question screens at 320, 375, 390, 430, 768, 1024, 1280, 1440,
  1920, 2560 and 3840 px, in English and light and in Arabic and dark: no sideways scrolling, clipped or overlapping text,
  or small touch targets.

Added in PR #16, on the complete app: settings as one ruled panel, a pickup line that stays straight beside long names, and no
sideways scrolling with 60-letter names or 150% text at 320, 390, 1024 and 1440 px, in both languages. Fixed on the way: a phone
button narrower than its own label, and an agent panel that opened scrolled past its welcome when text is enlarged.

Measured on that production build, on one Windows 11 machine. Runs made while the computer was busy were repeated.

| Page, as served today         | Lighthouse performance, accessibility | LCP           | CLS           | Slowest interaction tried   |
| ----------------------------- | ------------------------------------- | ------------- | ------------- | --------------------------- |
| Landing, desktop              | 100, 100                              | 0.3 s         | 0.009         | 40 ms                       |
| Landing, phone (simulated)    | **88**, 100                           | **3.1 s**     | 0.019         | 104 ms, 4x slower CPU       |
| Sign-in, desktop and phone    | 98 and 100, 100                       | 1.0 and 1.1 s | 0             | Not measured                |
| Workspace, through a proposal | Not measured: needs a session         | 0.5 s         | At most 0.002 | 40 ms; 72 ms, 4x slower CPU |

The landing page's phone score still waits for compressed files from the API area. It scrolls at 60 frames per second, and at 57
with a 4 times slower CPU.

Final regression pass, 2026-12-27, on this branch with PR #25: all seven screens at the 11 widths, in English and light and in
Arabic and dark, without a finding.

**Keyboard**, checked by script on all seven screens at 1440 px in both languages and at 390 px in English: Tab reaches every
control, and each has a name, a visible focus ring, and is in view and not covered. The sheet keeps focus and gives it back;
versions change with the arrow keys; focus goes to the page title after a view is kept. This does not replace a person's pass.

What is left: [integration plan](../INTEGRATION.md#what-is-left).

## MS-00 — Contract baseline and design refinement

Done 2026-12-27, before parallel development, on the project owner's instruction.

| Part                                 | Evidence                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| Contracts for every planned exchange | 49 contract tests: each example parses, and unsafe or contradictory payloads are rejected |
| Unsafe views cannot be kept          | Unit tests for each risk, and a browser test of the full-trays request                    |
| Interface built on the contracts     | The sample agent answers with contract payloads, parsed as a real response would be       |
| Boundaries and design rules in lint  | Checked with a deliberately wrong file: every violation was reported                      |
| Design refinement                    | Reviewed at 1440, 1280 and 390 px, across both themes and languages                       |

This replaced "Keep with 2 hidden" for urgent work: that button used to approve the unsafe view.

## MS-D01-03 — Agent panel, voice and approval

The interface was first tested against a sample agent (2026-12-27), since replaced by the API. **There is no
model or transcription yet, so this task is not complete.**

| Part                        | Evidence                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| Conversation                | Unit tests: proposal, question, impossible request, unreachable agent with retry, stop    |
| Recording                   | Browser test with a simulated microphone. Unit tests confirm it is released on every exit |
| Transcript editing          | Unit test with a fake transcription service                                               |
| Failures                    | Unit tests: denied, missing, unsupported, failed, not connected. Typing works after each  |
| Proposal, risk, alternative | Browser test: full trays shows 12 of 14 and the 2 hidden; the alternative shows 14        |
| Approve, choose, cancel     | Browser tests. Cancelling leaves `GET /api/orders` unchanged                              |

Not tested: a physical microphone, and browsers other than Chromium.

The approved refinements followed on 2026-12-27: coverage in words ("12 of 14 visible — 2 hidden"), a clearer
safer rule, stronger unit colors (at least 5.4:1 for text on them) and semantic text (at least 7:1), and records
that ease in and out between versions. They change the presentation only.

## MS-D01-05 — Settings, Arabic, themes and resilience

Only the parts that need no other area are done (2026-12-27).

| Criterion                                   | State                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| Languages, themes, desktop and mobile (A13) | Demonstrated for the current screens, including mirrored layout and Arabic digits       |
| Automated accessibility checks              | axe finds no problems in the table, preview and sheet, in both languages and themes     |
| Loading, empty and failed states (A12)      | Demonstrated for orders. Offline is treated as a failed request                         |
| Sign-in, sessions and personal settings     | Planned; needs MS-D03-02 and MS-D01-04                                                  |
| Manual accessibility pass                   | Planned. Keyboard flow is covered by a browser test, but no screen reader has been used |

A fluent Arabic reader should review the wording in `apps/web/src/i18n/ar.ts`.

## MS-D01-02 — Dynamic renderer and domain adapters

Verified 2026-12-27.

| Criterion                             | Evidence                                                                               |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| One renderer, separate adapters (A11) | Unit and browser tests with tasks, orders and trays. Lint keeps domains out            |
| ViewSpec mapping                      | Unit tests for each source, both visibility rules and both languages                   |
| Validation and a fixed registry       | Eight kinds of invalid plan; the registry must match the contract's layouts to compile |
| Contained fallback (A12)              | Unknown components, unknown fields and a component that crashes                        |
| No generated markup or code executed  | Markup in data appears as text, and extra configuration properties are refused         |

## MS-D01-01 — Design system, app shell and first task view

Verified 2026-12-27 on Windows 11 (Node.js 24.14.1).

| Criterion                                | Evidence                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| Design decisions made, both themes       | [Design system](design-system.md). Text contrast measured at 5.9:1 or higher |
| Workspace, desktop panel, phone sheet    | Browser test at 320 px; screens reviewed at 1280 and 360 px in both themes   |
| Table to urgent-first cards, then cancel | Browser test: the original order and all three tasks return                  |
| Temporary local configuration            | Since replaced by ViewSpec                                                   |
| Keyboard, focus and 320 px               | Browser tests, including no sideways scrolling                               |

## MS-00 — Engineering foundation

Verified 2026-12-27 on Windows 11 (Node.js 24.14.1), and on Linux in the `node:24-bookworm` Docker
image from a clean copy using `npm ci`.

| Check                                              | Windows | Linux  |
| -------------------------------------------------- | ------- | ------ |
| Formatting, lint, type checking                    | Passed  | Passed |
| Tests: contracts 7, API 12, web 5                  | Passed  | Passed |
| Production build                                   | Passed  | Passed |
| Browser smoke test: dev proxy and production build | Passed  | Passed |

Hosted CI also passed on this repository's first commit (`5708d05`).

This repository starts from a snapshot of the completed foundation. The earlier history and its
contributor record are kept in a private archive.

Open points:

- The team should review [unresolved ownership](../team-workflow.md#unresolved-ownership).

## Decisions

Architecture decisions are in [architecture](../architecture.md#decisions).
