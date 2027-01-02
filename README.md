<div align="center">

<img src="docs/assets/branding/hero.webp" width="100%" alt="MySide AI. AI built around the way you work. Your role. Your context. Your team. Finally, an AI on your side.">

<br>

**A personal and team AI workspace that adapts to your role, your data and the way you work.**<br>
Ask in English or Egyptian Arabic, typed or spoken. AI interprets. Software calculates. You decide.

<a href="https://myside-api-cahy2.sprites.app"><img src="docs/assets/branding/button-live-demo.svg" alt="Try the live demo" height="40"></a>
<a href="docs/presentation/MySide-AI-Presentation.pdf"><img src="docs/assets/branding/button-presentation.svg" alt="Presentation" height="40"></a>
<a href="docs/research/MySide-AI-Technical-Paper.pdf"><img src="docs/assets/branding/button-paper.svg" alt="Technical paper" height="40"></a>
<a href="docs/guides/MySide-AI-Judge-Guide.pdf"><img src="docs/assets/branding/button-judge-guide.svg" alt="Judge guide" height="40"></a>
<a href="#run-it-locally"><img src="docs/assets/branding/button-quick-start.svg" alt="Quick start" height="40"></a>

[![CI](https://github.com/saheramr137/MySide-AI-Hackmas/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/saheramr137/MySide-AI-Hackmas/actions/workflows/ci.yml)
![Runs on Fly.io Sprites](https://img.shields.io/badge/Fly.io-Sprites-5a31e0)
![Sprites Connectors: Gemini, Deepgram, Box](https://img.shields.io/badge/Sprites_Connectors-Gemini_%C2%B7_Deepgram_%C2%B7_Box-5a31e0)
![Node.js 24](https://img.shields.io/badge/Node.js-24-5a31e0)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-5a31e0)
![React 19](https://img.shields.io/badge/React-19-5a31e0)

[Overview](#overview) · [Try it](#try-myside-ai) · [90-second demo](#a-90-second-demo-for-judges) · [Features](#what-it-can-do) · [Prompts](#talk-to-the-myside-agent) · [How it decides](#how-the-agent-decides) · [Sprites](#built-on-flyio-sprites) · [Run it](#run-it-locally) · [Documents](#documents)

</div>

## Same data. Different worlds.

<div align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/animations/same-data-different-worlds.png">
  <img src="docs/assets/animations/same-data-different-worlds.gif" width="880" alt="Animation: 14 shared units become two views. The owner sees three batches, the team operator sees deadlines. Asking for full batches only would hide two units for John, so that view can't be kept. A safer version keeps all 14 in sight.">
</picture>
<br>
<sub>An illustration with the numbers of the guest demo. <a href="docs/assets/animations/same-data-different-worlds.png">Still picture</a></sub>
</div>

## Overview

**The problem.** You explain your job to an AI tool, and tomorrow you explain it again. Meanwhile most software shows everyone the same screen, whether they plan the work, do the work or pay for it.

**MySide turns that around.** You say what matters to you. MySide shows what it understood, tries it on the real records, and arranges the workspace around it. Nothing is changed or remembered until you say yes.

|                    | Your own data                                                 | A team's shared work                                                     |
| ------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **You bring**      | A table: expenses, invoices, shipments, anything in rows      | Orders and tasks that everyone works on                                  |
| **You ask**        | “What percentage of my spending was Home?”                    | “Only show full batches”                                                 |
| **MySide does**    | Plans the calculation, checks it, and calculates it in code   | Designs a view and simulates it on the live records                      |
| **You get**        | An answer with its chart, its table and how it was calculated | A preview, a warning if urgent work would disappear, and a safer version |
| **Stays the same** | Your records                                                  | The records, and everyone else's view                                    |

## Try MySide AI

1. Open **[myside-api-cahy2.sprites.app](https://myside-api-cahy2.sprites.app)**.
2. Choose **Try the live demo**. You need no account.

You get a workspace of your own, with made-up records and two roles: **Owner** and **Team operator**. It is deleted after four hours.

| In the guest demo                                      | Needs a signed-in account                                      |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| Eight example tables, questions, charts and kept views | Importing your own CSV file and saying what its columns mean   |
| Goals, limits, comparisons, exceptions, timelines      | Keeping your workspace for longer than four hours              |
| “What I remember”: confirm, edit, pause, forget        | Box: bringing in order files and sending reports (owners only) |
| Orders and tasks as owner and as team operator         |                                                                |

> [!NOTE]
> Questions in your own words use Gemini, with a daily limit that all visitors share. When it is used up, suggested questions, ready-made views, calculations, kept views, orders and tasks still work, and the app says that no AI answered.

## A 90-second demo for judges

This path uses buttons, so it also works when the AI is unavailable.

|       | Do this                                                                                                               | What to notice                                                                                                     |
| ----- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **1** | Under **Data**, open **Personal expenses**                                                                            | Totals, charts and suggested questions. _No AI chose or wrote these numbers_                                       |
| **2** | In the agent panel, choose **What is the total “Amount (EGP)” for each “Category”?**                                  | The answer as a sentence, a chart and a table                                                                      |
| **3** | Scroll to **How this was calculated**                                                                                 | Which records were used, and that one record without an amount was left out, not counted as zero                   |
| **4** | Open **Orders** as the **Owner**                                                                                      | 14 units to complete: 4 for Sarah, 10 for John                                                                     |
| **5** | **Change view → Full batches only**. If MySide asks for a capacity, answer 12                                         | The request is only tried. Your view has not changed                                                               |
| **6** | Look at **As you asked**                                                                                              | **12 of 14 visible. 2 units for John would be out of sight, due at 5:00 PM.** There is no button to keep this view |
| **7** | **Show the safer version**, then **Keep this view**                                                                   | Batches that are due within 30 minutes stay visible: 14 of 14                                                      |
| **8** | **Open the team operator's screen in a new tab**, then **Change view → Cards, biggest orders first → Keep this view** | The same orders, arranged for another person. The owner still sees batches                                         |
| **9** | Back as the owner, **Let an urgent order arrive**                                                                     | 3 units for Layla appear for both people, each in their own view                                                   |

<table>
<tr>
<td width="50%"><img src="docs/assets/screenshots/orders-full-batches-risk.webp" alt="Preview of full batches only. 12 of 14 units visible, 2 units for John would be hidden, and the view can't be kept."></td>
<td width="50%"><img src="docs/assets/screenshots/orders-safer-version.webp" alt="The safer version shows partial batches that are due within 30 minutes. All 14 units are visible and the view can be kept."></td>
</tr>
<tr>
<td align="center"><b>As you asked.</b> Two urgent units would disappear.</td>
<td align="center"><b>The safer version.</b> Everything urgent stays in sight.</td>
</tr>
<tr>
<td><img src="docs/assets/screenshots/orders-owner-batches.webp" alt="The owner's view after Layla's order arrives: 17 units in three batches."></td>
<td><img src="docs/assets/screenshots/orders-operator-cards.webp" alt="The team operator's view of the same 17 units as cards: John, Sarah and Layla."></td>
</tr>
<tr>
<td align="center"><b>The owner</b> plans in batches.</td>
<td align="center"><b>The team operator</b> sees the same 17 units as orders.</td>
</tr>
</table>

More to check, with expected results: the [Judge guide (PDF)](docs/guides/MySide-AI-Judge-Guide.pdf) and the [User guide](docs/guides/USER-GUIDE.md).

## What it can do

<table>
<tr>
<td width="50%"><img src="docs/assets/screenshots/answer-with-shares.webp" alt="An answer about December expenses: a sentence, a bar chart, and a table with amounts and percentages."></td>
<td width="50%"><img src="docs/assets/screenshots/view-goal.webp" alt="The Goal view: 9,982.10 EGP of a 12,000 EGP limit, with a slider to try another limit."></td>
</tr>
<tr>
<td align="center">An answer, its chart, its table and its calculation</td>
<td align="center">A limit that you have set, and “what if it were different?”</td>
</tr>
<tr>
<td><img src="docs/assets/screenshots/arabic-answer.webp" alt="The workspace in Arabic, right to left. Three questions in Egyptian Arabic are answered at once."></td>
<td><img src="docs/assets/screenshots/what-i-remember.webp" alt="The page What I remember lists a limit that is watched and two preferences, each to edit or forget."></td>
</tr>
<tr>
<td align="center">Three questions at once, in Egyptian Arabic</td>
<td align="center">Everything that it remembers, to edit or forget</td>
</tr>
</table>

**Where:** ● guest demo · ○ signed-in account · ◇ optional, off on the public deployment

|                   | Capability                                                                                             | Where |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ----- |
| **Ask**           | Questions in your own words, in English, Egyptian Arabic, or Arabic in Latin letters                   | ●     |
|                   | Follow-ups such as “and the previous month?” that keep what the last answer was about                  | ●     |
|                   | Voice input. You check the text before it is sent                                                      | ●     |
| **Understand**    | Totals, averages, shares of a total, comparisons and timelines, as sentences, charts and tables        | ●     |
|                   | How every answer was calculated, and what was left out                                                 | ●     |
|                   | Six views of a table: Briefing, Goal, Compare, Exceptions, Timeline, Records                           | ●     |
|                   | Kept views, calculated again each time they are opened                                                 | ●     |
| **Make it yours** | Goals, limits and budgets, with “what if”                                                              | ●     |
|                   | Preferences that hold always, for one table, or only in a situation                                    | ●     |
|                   | Nothing is remembered without a yes. Read, edit or forget all of it, and pause a limit that is watched | ●     |
| **Work together** | Orders and tasks as tables, cards or batches, for each person in their own way                         | ●     |
|                   | Every view is tested first. One that hides urgent work can't be kept                                   | ●     |
|                   | A view for now only, and a way back to the saved or the original one                                   | ●     |
|                   | Completing a batch, which changes the shared records and is confirmed separately                       | ●     |
| **Bring data**    | CSV files up to 1 MB and 5,000 rows. Unclear columns become a question                                 | ○     |
|                   | New versions of a file, and what changed since the last one                                            | ○     |
|                   | Order files from Box, and reports back to Box                                                          | ○     |
| **More**          | Finding a remembered situation by its meaning, with Pinecone                                           | ◇     |

What is planned is in the [roadmap](#roadmap), not here.

## Talk to the MySide Agent

Copy these. Prompts marked _no AI_ also work when no model is available. The others need Gemini.

**Personal expenses** (open **Data → Personal expenses** first)

| You want to                   | Say                                                                                                                                                 | What happens                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Set a limit<br/>_no AI_       | `My December 2026 amount limit is 12,000 EGP. I look at it by category. I prefer charts.`                                                           | MySide shows what it understood. **Remember and apply** keeps it                   |
| See what is left<br/>_no AI_  | `What was my December budget, and how much of it is left?`                                                                                          | 9,982.10 of 12,000 EGP, so 2,017.90 EGP is left                                    |
| Find what matters<br/>_no AI_ | `What should I pay attention to?`                                                                                                                   | The finding that deserves a look, why, and how it was calculated                   |
| Try another limit<br/>_no AI_ | `What if my limit were 10,000?`                                                                                                                     | 99.8% of it would be used. Your saved limit stays                                  |
| Understand a percentage       | `What percentage of my total December 2026 spending does each category represent?`                                                                  | Home 78.14%, Food 15.05%, Fun 6.81%, and the total they are parts of               |
| Compare two months            | `Compare my December 2026 spending with November 2026. Show the absolute difference and percentage change for each category and the overall total.` | Down 1,384.30 EGP (12.2%). Fun is new, Clothes is gone                             |
| Go on from an answer          | `What about the previous month?`                                                                                                                    | The same question for the month before the one on the page                         |
| Look for savings              | `Where did most of my money go in December, and which expenses should I focus on reducing?`                                                         | The largest parts and what rose. It does not claim to know what you can do without |
| Forget<br/>_no AI_            | `Forget my target`                                                                                                                                  | Asks first, then forgets                                                           |

<details>
<summary><b>The same in Egyptian Arabic</b></summary>

| You want to                             | Say                                                                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| See what is left of a limit<br/>_no AI_ | <div dir="rtl">هو أنا كنت محدد ميزانية كام لشهر ديسمبر؟ وفاضلي منها كام؟</div>                                               |
| Ask about “that amount”                 | <div dir="rtl">طب وإيه أكتر بند صرفت عليه من المبلغ ده؟ وبيمثل كام في المية من إجمالي مصاريفي؟</div>                         |
| Ask three things at once                | <div dir="rtl">أنا صرفت كام في شهر ديسمبر 2026؟ وإيه أكتر حاجة صرفت عليها؟ وهل أنا عديت الميزانية اللي حددتها قبل كده؟</div> |
| Show tasks as cards, by priority        | <div dir="rtl">اعرضلي المهام كروت مرتبة بالأولوية</div>                                                                      |
| Full batches, and nothing urgent hidden | <div dir="rtl">الدفعة بتاخد ستة بس، وريني الدفعات المليانة ومتخبيش حاجة معادها خلال نص ساعة</div>                            |

</details>

**Orders and Tasks**

| You want to                   | Where  | Say                                                                                                                                                                     | What happens                                                                   |
| ----------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Sort by size<br/>_no AI_      | Orders | `Show the biggest orders first, as cards`                                                                                                                               | John before Sarah                                                              |
| See full batches<br/>_no AI_  | Orders | `Only show full batches`                                                                                                                                                | The warning about John's two units, and a safer version                        |
| Use your capacity<br/>_no AI_ | Orders | `My capacity is five at a time`                                                                                                                                         | Batches of 5, 5 and 4                                                          |
| See urgent tasks<br/>_no AI_  | Tasks  | `Show my tasks as cards, urgent ones first`                                                                                                                             | “Review proposal” comes first, marked Urgent                                   |
| Choose the fields             | Orders | `Show my orders as cards, sorted by earliest deadline first. Include the customer name, due date and completed units on each card.`                                     | Cards for Sarah, then John. Check that every field is there before you keep it |
| Try it once                   | Orders | `For this time only, show my orders as cards with the latest deadline first. Include customer name, due date and completed units. Keep my usual preferences unchanged.` | **Use for now** in place of Keep. **Back to my view** returns                  |
| Be remembered                 | Tasks  | `I always prefer cards`                                                                                                                                                 | MySide asks whether to remember it. Settings shows it and can forget it        |

If MySide can't tell what you mean, it asks. Name the month, the column or the order, and it usually goes on at once.

## Read a proposal

| On the page                                              | What it means                                                                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Preview**                                              | The request was tried on the records. Nothing has changed                                                        |
| **Your view now** · **As you asked** · **Safer version** | Three versions of the same records, to compare                                                                   |
| **12 of 14 visible**                                     | How many records stay in sight, and how many would be hidden                                                     |
| **This view can't be kept**                              | It would hide work that is overdue or due within 30 minutes, or plan batches larger than your confirmed capacity |
| **This view hides work that is due later**               | A warning. You may still keep it                                                                                 |
| **Keep this view**                                       | Your saved view becomes this one, for you alone                                                                  |
| **Use for now** · **Back to my view**                    | Use it for a while. The saved view stays as it is                                                                |
| **Cancel**                                               | Nothing happens                                                                                                  |
| **Restore original view**                                | Back to the plain table                                                                                          |
| **Remember** · **Forget**                                | Separate from the view. A preference is only kept if you confirm it                                              |

**A view is how you see records, never the records themselves.** Two people can look at one order in two ways. What does change the records, such as completing a batch, is an action of its own, with its own confirmation, and happens once even if it is sent twice.

## How the agent decides

**The model proposes, and never decides.** It turns a sentence into a small, structured plan. Ordinary tested code does everything else.

| The model                                        | Deterministic code                                             |
| ------------------------------------------------ | -------------------------------------------------------------- |
| Reads the request                                | Decides who is asking and what they may see                    |
| Chooses a measure, a group, an order or a period | Checks the plan: schema, columns, types, versions, permissions |
| Asks when something is unclear                   | Calculates every number, and words the answer from it          |
| Suggests a preference to remember                | Simulates views, finds risks and looks for a safer version     |
|                                                  | Saves only what was approved                                   |

It never runs SQL, never writes interface code, and never sees your imported records or the results.

**1. From your words to a plan**

```mermaid
flowchart TD
    A["You ask, typed or spoken"] --> B["Who is asking, what may they see,<br/>and what was said before?"]
    B --> C{"Understood<br/>without a model?"}
    C -- "yes" --> E{"Is the plan valid?"}
    C -- "no" --> D["Gemini proposes<br/>a structured plan"]
    D --> E
    E -- "correctable" --> D
    E -- "unclear" --> Q["Asks you, or says<br/>what it can't do"]
    E -- "valid" --> F["A checked plan"]
    D -- "unavailable" --> X["Says so, and keeps<br/>your request"]

    classDef you fill:#fe6919,stroke:#fe6919,color:#1b0b02
    classDef model fill:#6348f2,stroke:#6348f2,color:#ffffff
    classDef done fill:#1f8f63,stroke:#1f8f63,color:#ffffff
    class A,Q you
    class D model
    class F done
```

**2. From the plan to your screen**

```mermaid
flowchart TD
    F["A checked plan"] -- "a question" --> G["Calculates in code"]
    G --> R["Answer, chart, table<br/>and how it was calculated"]
    F -- "another view" --> H["Simulates it on<br/>the live records"]
    H --> I{"Would urgent<br/>work be hidden?"}
    I -- "yes" --> J["Blocks it, and looks<br/>for a safer version"]
    I -- "no" --> K["Preview. You decide"]
    J --> K
    K -- "cancel" --> Z["Nothing changes"]
    K -- "approve" --> L{"Same records, same<br/>version, still safe?"}
    L -- "no" --> M["Asks for a<br/>new preview"]
    L -- "yes" --> O["Your view is saved,<br/>or used for now"]
    O ~~~ space[" "]

    classDef you fill:#fe6919,stroke:#fe6919,color:#1b0b02
    classDef model fill:#6348f2,stroke:#6348f2,color:#ffffff
    classDef done fill:#1f8f63,stroke:#1f8f63,color:#ffffff
    class K you
    class R,O,Z done
    style space fill:none,stroke:none
```

<sub>Orange: you. Purple: the model. Green: finished. Everything else is deterministic code.</sub>

### Memory

Remembering is a decision of its own. SQLite holds it, for one person in one workspace.

```mermaid
flowchart TD
    S["You say what matters"] --> Y{"Remember it?<br/>You decide"}
    Y -- "yes" --> R["Remembered"]
    Y -- "just this time" --> J["Used once,<br/>not stored"]
    Y -- "no" --> N["Nothing is stored"]
    R --> F["Forgotten<br/>when you say so"]
    R <--> E["Edited, or paused<br/>if it is a watched limit"]
    R <--> O["Set aside while you<br/>ask for something else"]
    O ~~~ space[" "]

    classDef you fill:#fe6919,stroke:#fe6919,color:#1b0b02
    classDef keep fill:#6348f2,stroke:#6348f2,color:#ffffff
    class Y you
    class R keep
    style space fill:none,stroke:none
```

What you ask now always counts more than what is remembered, and no memory can hide urgent work or open data that you may not see.

### One set of records, many views

```mermaid
flowchart TB
    R[("Shared records<br/>17 units, 3 orders")]
    R --> P1["Owner's permissions"] --> S1["Owner's saved view<br/>and preferences"] --> V1["Batches,<br/>urgent ones always visible"]
    R --> P2["Operator's permissions"] --> S2["Operator's saved view<br/>and preferences"] --> V2["Cards,<br/>biggest orders first"]
    V2 -- "Complete a batch:<br/>confirmed, and happens once" --> R
    V2 ~~~ space[" "]

    classDef store fill:#6348f2,stroke:#6348f2,color:#ffffff
    class R store
    style space fill:none,stroke:none
```

## Architecture

```mermaid
flowchart TB
    U["You, in the browser"] <--> W["React app<br/>apps/web"]
    W <-- "typed requests, checked on both sides<br/>packages/contracts" --> API
    subgraph S ["One Fly.io Sprite"]
        API["Express API<br/>apps/api"] --> AG["Agent<br/>plans, checks, limits"]
        AG --> EN["Engine<br/>calculates and simulates"]
        EN --> DB[("SQLite<br/>records, views, memory")]
    end
    API --> C["<b>Sprites Connectors</b><br/>Google Gemini<br/>Deepgram<br/>Box"]
    API --> K["WorkOS<br/>direct SDK"]
    AG -.-> PC["Pinecone<br/>optional, off"]
    PC ~~~ space[" "]

    classDef conn fill:#6348f2,stroke:#6348f2,color:#ffffff
    class C conn
    style space fill:none,stroke:none
```

| Workspace                                  | Role                                                             | Built with                                   |
| ------------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------- |
| [`apps/web`](apps/web)                     | The browser app                                                  | React 19, Vite, TanStack Query, Tailwind CSS |
| [`apps/api`](apps/api)                     | The API, the agent and the engine. Also serves the built web app | Node.js 24, Express 5, `node:sqlite`         |
| [`packages/contracts`](packages/contracts) | One set of schemas and types for both sides                      | Zod                                          |

More: [Architecture](docs/architecture.md) · [API contracts](docs/contracts.md) · [How questions become plans](docs/ai/dataset-integration.md) · [Personal memory](docs/ai/personal-memory.md)

## Built on Fly.io Sprites

MySide AI runs on **one Fly.io Sprite**: one Node.js process that serves the app and the API, with its SQLite database on the Sprite's own disk.

- **State that stays.** Views, memories and records are on the persistent disk. The Sprite sleeps when nobody is there and wakes with the next visitor.
- **Releases with a way back.** Each release gets a checkpoint and a verified copy of the database. The new version is tried beside the running one, on a copy of the data. The switch takes seconds, and so does the way back. → [Deployment](docs/api/deployment.md)
- **Keys outside the application.** Requests to Gemini, Deepgram and Box go to the Sprites gateway, which adds the credential. None of those three keys is in the code or on the Sprite.
- **A workspace for every visitor.** Each guest gets a small SQLite file of their own beside the live database. It is deleted after four hours.

### Three real Sprites Connectors

| Service           | Connected through     | What it does here                                        | On the public deployment                       |
| ----------------- | --------------------- | -------------------------------------------------------- | ---------------------------------------------- |
| **Google Gemini** | **Sprites Connector** | Understands requests and proposes structured plans       | On                                             |
| **Deepgram**      | **Sprites Connector** | Turns English and Egyptian Arabic speech into text       | On                                             |
| **Box**           | **Sprites Connector** | Brings in an owner's order files, and sends reports back | On for signed-in owners. Guests have no access |
| WorkOS            | Direct SDK            | Sign-in and roles                                        | On. Registration is closed                     |
| Pinecone          | Direct, optional      | Finds a remembered situation by its meaning              | Off                                            |

Gemini makes the workspace answer to your words, Deepgram to your voice, and Box brings in the files that a team already has.

## Run it locally

You need **Node.js 24** (24.14 or later) and **npm 11**. No account, key or paid service is needed.

```sh
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git
cd MySide-AI-Hackmas
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>, choose **Open the workspace**, then **Mona** (owner) or **Omar** (team operator). The database is created with made-up records on the first start.

Without a Gemini key, the panel says **No AI model here**. Suggested questions, ready-made views, set phrases, goals, orders and tasks all work.

To see what a guest sees, run the production build:

<table>
<tr><th>macOS and Linux</th><th>Windows PowerShell</th></tr>
<tr><td>

```sh
npm run build
VISITOR_DEMOS=5 npm start
```

</td><td>

```powershell
npm run build
$env:VISITOR_DEMOS = "5"; npm start
```

</td></tr>
</table>

Then open <http://127.0.0.1:3000>. Keys for real providers, tests and troubleshooting are in the **[Local setup guide](docs/guides/LOCAL-SETUP.md)**.

## Testing and reliability

| Check                      | Result       | Where                                                                                                                            |
| -------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| API                        | 4,090 passed | GitHub Actions, on [`aa2f168`](https://github.com/saheramr137/MySide-AI-Hackmas/commit/aa2f1685c35f66e67dd912702bc433778ace0275) |
| Web app                    | 255 passed   | The same run                                                                                                                     |
| Contracts                  | 268 passed   | The same run                                                                                                                     |
| Browser                    | 502 passed   | The same run, against the development and the production server                                                                  |
| Access and guest isolation | 27 passed    | A script against the public deployment of that version, from outside                                                             |

- **Numbers come from code.** The sentence, the chart, the table and the calculation details use the same result. A missing value is never zero.
- **A plan is untrusted input.** It is checked against a schema, the columns, their types and your permissions.
- **Approval counts for what you saw.** If the records, the view or the risk changed since the preview, it has to be previewed again.
- **Failures are said, not hidden.** If the AI is unavailable, nothing pretends to be its answer.
- **What leaves the server:** your question, column names and types, and the values of columns marked as shareable. Imported records, results and saved limits stay. Words you type yourself are sent as you typed them, and recordings go to Deepgram.

**With the real model.** Nine questions about the expenses example, in both languages, each passed at least once with real Gemini on a local build. That took several runs with fixes between them: seven passed in the main run, and two after another fix. It was not one perfect run, and not on the public deployment. The [technical paper](docs/research/MySide-AI-Technical-Paper.pdf) has the details.

**Known limits**

- The model can misread a request, leave out a field, or ask a question that was not needed. Read the preview before you keep it.
- Requests to filter tasks, to use “my saved order”, or to remember a batch capacity in your own words are not reliable yet. Use the ready-made views and Settings.
- Listening to an answer leaves out some added sentences about budgets and advice.
- A watched limit is looked at when you open the data. Nothing runs in the background.
- One server is for one organization. This is a prototype: please use made-up data.

## Documents

<table>
<tr>
<td width="33%" align="center" valign="top"><a href="docs/research/MySide-AI-Technical-Paper.pdf"><img src="docs/assets/previews/technical-paper.webp" width="220" alt="First page of the technical paper"></a><br><b><a href="docs/research/MySide-AI-Technical-Paper.pdf">Technical paper</a></b><br><sub>PDF, 18 pages. Design, evaluation and limits</sub></td>
<td width="33%" align="center" valign="top"><a href="docs/guides/MySide-AI-Judge-Guide.pdf"><img src="docs/assets/previews/judge-guide.webp" width="220" alt="The walkthrough in the judge guide"></a><br><b><a href="docs/guides/MySide-AI-Judge-Guide.pdf">Judge guide</a></b><br><sub>PDF, 2 pages. Steps and expected results</sub></td>
<td width="33%" align="center" valign="top"><a href="docs/presentation/MySide-AI-Presentation.pdf"><img src="docs/assets/previews/presentation.webp" width="260" alt="Title slide of the presentation"></a><br><b><a href="docs/presentation/MySide-AI-Presentation.pdf">Presentation (PDF)</a></b><br><sub><a href="docs/presentation/MySide-AI-Presentation.pptx">PowerPoint with animations</a>. Its test and release figures are from January 1, before the public release</sub></td>
</tr>
</table>

| For                     | Read                                                                                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Using MySide AI         | [User guide](docs/guides/USER-GUIDE.md)                                                                                                                                                                                                                                                                       |
| Running and changing it | [Local setup](docs/guides/LOCAL-SETUP.md) · [Architecture](docs/architecture.md) · [API contracts](docs/contracts.md) · [Design system](docs/web/design-system.md)                                                                                                                                            |
| Product                 | [Principles and acceptance scenarios](docs/product.md) · [Demonstration steps](docs/demo.md) · [One file, two people](docs/demo/README.md)                                                                                                                                                                    |
| The agent               | [Questions and plans](docs/ai/dataset-integration.md) · [Personal memory](docs/ai/personal-memory.md) · [Voice](docs/ai/voice-intelligence.md)                                                                                                                                                                |
| Operating it            | [Deployment](docs/api/deployment.md) · [Box](docs/api/box.md) · [Contest submission](docs/submission.md)                                                                                                                                                                                                      |
| The team                | [Integration plan](docs/INTEGRATION.md) · [Workflow](docs/team-workflow.md) · Progress: [web](docs/web/progress.md), [AI](docs/ai/progress.md), [API](docs/api/progress.md) · Tasks: [web](docs/web/tasks.md), [AI](docs/ai/tasks.md), [API](docs/api/tasks.md) · [Instructions for coding agents](AGENTS.md) |

## Proposed business model

**For** small teams in which one person plans the work and others do it, from the same list that keeps changing. They need the same records and different answers to “what should I do next?”

**The value** is less time spent on personal copies of a shared list, and no urgent work that disappears behind someone's filter.

**Proposed pilot price: $29 per location per month.** This is a proposal. Nothing takes a payment, and there are no customers or revenue yet. A first pilot would measure preparation time and missed urgent work before and after.

## Roadmap

None of this exists yet.

| Area              | Next                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------- |
| **Understanding** | More reliable requests for fields, filters and saved orders, and fewer needless questions |
| **Memory**        | Capacities, sorting and situations remembered from your own words                         |
| **Languages**     | A test set of unseen questions in English, Egyptian Arabic and a mix of both              |
| **Analytics**     | More kinds of charts, and answers that combine several calculations                       |
| **Data**          | Spreadsheets and databases, and checks in the background if you agree to them             |
| **Accessibility** | Spoken answers that say everything that is on the page                                    |
| **Evaluation**    | Repeated live runs on a fixed build, and tests with real teams                            |
| **Teams**         | Several organizations on one server, administration and retention rules                   |

## Contributing

Read the [team workflow](docs/team-workflow.md) first, and run `npm run check` before you open a pull request. No license has been chosen yet, so please ask before you reuse the code.

<div align="center">
<br>
<b>MySide AI</b><br>
Your role. Your context. Your team.<br>
Finally, an AI on your side.
<br><br>
<sub>Built for Fly.io Hack-mas 2026. All records in the demo and the pictures are made up.</sub>
</div>
