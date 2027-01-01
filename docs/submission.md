# Contest submission

Everything for the entry is here. Rules read again on the [contest page](https://fly.io/hackmas/) on 2027-01-01, and the [form][form] on 2026-12-27.
**Deadline: 11:59 PM Pacific on Friday, January 1, 2027** (Saturday, January 2, 9:59 AM in Cairo). Send it a day earlier.

> **Which version these texts describe.** Since 2026-12-31 they describe the [release candidate](INTEGRATION.md#pull-requests), in which no line of work is the default. The deployed `cf7b08f`
> still shows the earlier demonstration with its earlier words. If the entry is sent before the candidate is deployed, use the texts of that version, which were tried on it word for word:
> `git show bbb848d:docs/submission.md`. The new ones have been tried only on a computer of the team, not on the Sprite.

## Requirements

| Rule                                 | State                                                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Built from December 26 to January 1  | The history of this repository                                                                                               |
| An agent that runs on Fly.io Sprites | Met: the Sprite `myside-api`                                                                                                 |
| At least one Sprites connector       | Met by Gemini, by Deepgram and by Box: [evidence](#integrations)                                                             |
| Public code on GitHub                | Met: <https://github.com/saheramr137/MySide-AI-Hackmas>                                                                      |
| A public address for the demo        | **Open:** the project owner decides                                                                                          |
| A public post that tags @flydotio    | **Open.** X, Bluesky, LinkedIn or Reddit, with a short demo                                                                  |
| The person who enters may take part  | **To confirm** by that person: a Fly.io account, and not a resident of a country that the page excludes. Egypt is not listed |

Pinecone and Box are not needed. The page names no conditions for the partners' prizes, and none of them asks for more than the rule above.

## Integrations

| Service  | How it is reached                                   | Evidence                                                                                                                                                                                                                        |
| -------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gemini   | **Sprites connector,** through its gateway          | The server holds only the word `placeholder` as its key. Google refuses that key directly (400), and the gateway answers (200). Used by real accounts on 2026-12-28                                                             |
| Deepgram | **Sprites connector,** through its gateway          | The server has no key. A person's English and Egyptian Arabic became text on 2026-12-28                                                                                                                                         |
| Box      | **Sprites connector,** through its gateway          | The server has no token. On 2026-12-28 files were listed, downloaded and sent with the real Box: [results](api/progress.md#box). A real owner used it in the running app. Only for owners with a real account, not for visitors |
| WorkOS   | Directly, with its SDK. **Not through a connector** | An owner and an operator signed in on 2026-12-28                                                                                                                                                                                |

## The form

| Question                                 | Answer                                                               |
| ---------------------------------------- | -------------------------------------------------------------------- |
| Name, email, email of the Fly.io account | The person who enters                                                |
| What is your agent called?               | MySide AI                                                            |
| What does your agent do?                 | The description below                                                |
| Which Sprites connector(s) did you use?  | Google Gemini, Deepgram and Box                                      |
| Link to your code                        | <https://github.com/saheramr137/MySide-AI-Hackmas>                   |
| Link to your demo                        | <https://myside-api-cahy2.sprites.app>, once it is public            |
| Link to your post                        | The public post                                                      |
| Anything else?                           | The text for judges below, with the passwords. They belong here only |

**Description**

> MySide AI is a personal and team AI workspace that adapts to your own data, responsibilities and workflows. Bring a table from any kind of work and ask about it,
> by voice or text: every answer is calculated from your records and shows how. In a team, each person describes how they want to see shared work. The agent designs a view,
> tests it on the live records, warns when it would hide something urgent, and offers a safer version. Nothing changes until the person approves it.

**Longer, if the form or the page of the project has room**

> Software shows everyone the same screen. MySide AI turns that around.
>
> **Ask your data.** Open a table, from expenses to shipments, and ask in English or Egyptian Arabic, typed or spoken. The model only proposes a plan. MySide checks the plan against your columns, calculates the answer itself,
> and shows which records it used. If a question can mean two things, it asks instead of guessing. The model sees the question, the names of columns and values marked for it, and never the records themselves.
>
> **Shape shared work.** Say how you want to see the orders. The agent designs a view as data, never as code, and tests it on the live records. If it would hide something urgent, it says so and offers a safer version. When an
> urgent order arrives later, it notices that a view you kept is not safe any more.
>
> **You decide.** Nothing changes until you approve it, your view never changes an order, and it remembers only what you confirm.
>
> Built in TypeScript with SQLite. It runs on a Fly.io Sprite, and reaches Gemini, Deepgram and Box through Sprites connectors, so the server holds no key for them. Signing in is done by WorkOS.

**For judges**

> Open the link, choose "Open the workspace", then "Continue to sign in". No Fly.io account is needed.
> Team operator: [address] / [password]. Owner: [address] / [password], in a second browser or a private window.
> Start as the team operator and ask: "Only show full batches of six". Then choose "Show the safer version". Speak, or ask in Arabic, if you like.
> Everything shown is synthetic, and the clock of the example orders always says 4:40 PM. If somebody was here before you, the owner can choose Settings,
> "Reset the example records". WorkOS signs people in through its SDK, not through a connector.

**For judges, with demonstrations for visitors.** **Use this text** instead of the one above. No password is needed:

> Open the link and choose "Try the live demo". You get a workspace of your own, with made-up data from different kinds of work. No account is needed.
> Under Data, open any example, such as expenses, campaigns or shipments, and choose a question. The answer is calculated from the records, and says how.
> Then open Orders, choose "Team operator" at the top and ask: "Only show full batches of seven, as cards". It hides nothing, so keep it. Now choose "Let an urgent order arrive". MySide notices that your view would hide
> the new order, says so, and offers a safer version that it has tested. Nothing changes until you choose it.
> Then open the owner's screen in a new tab, record a batch as completed, and see it arrive there, in the owner's own view. Speak, or ask in Arabic, if you like.
> The clock of the orders always says 4:40 PM, and everything is deleted after four hours.

The part about orders was done on the deployed version, `cf7b08f`, on 2026-12-28, in its earlier words: [results](api/progress.md#deployed-version). The examples under Data are not in that version. Visitors have no Box, so do not promise it to judges.

## Accounts for judges

- Two accounts made only for this, one with the role `baker` (shown as "Team operator") and one `owner`, on addresses the team controls. **Never a personal account,** and no access to the
  dashboards of WorkOS, Fly.io, Google or Deepgram. In the app, an owner can see orders and reset the example records, and nothing more.
- With email and password. If WorkOS sends a code by email instead, a judge cannot get in: turn on passwords under Authentication in WorkOS.
- Try both in a private window before sending the form. If WorkOS asks for a confirmation or another factor, finish it, then try again.
- **Two accounts are not enough for several judges at once.** When 20 people on one account saved a view or completed a batch at the same moment, one succeeded and
  19 were told that their screen was out of date. Nothing was damaged, but it is a poor first impression. A completed batch also changes the numbers of the
  demonstration for the next judge, and only an owner can reset them. This is why judges get a demonstration of their own once it is deployed; these accounts are then only a reserve.
- Everyone who shares an account also shares its view, memories and [limits](contracts.md#limits): 10 requests a minute, 150 a day.
- Delete both after the winners are announced.

## Opening the address

Only after the project owner has approved it:

```sh
fly sprites config update -o saher-amr -s myside-api --url-auth public
```

Then, from a device that is not signed in to Fly.io: the landing page opens, `/api/orders` answers 401, `/api/session/options` lists no demo users,
and both accounts for judges can sign in. **To close it again,** the same command with `--url-auth sprite`. To stop only the paid services, set
`DAILY_REQUEST_LIMIT=0` ([how](api/deployment.md#operate)).

| Safeguard                 | State                                                                                                                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in and permissions   | Every record needs a WorkOS account of our organization with a role                                                                                                                                 |
| Requests to the providers | At most 500 a day to each, for everyone together                                                                                                                                                    |
| Connectors                | Only Sprites whose name begins with `myside-api` may use them                                                                                                                                       |
| Backups                   | Checkpoints, and verified copies in `~/myside-data/backups`                                                                                                                                         |
| Limit of the Sprite       | **$1.00 a month,** of which $0.12 was used on 2026-12-28. When it is reached, Fly.io refuses every request until the month ends. A visible tab keeps the Sprite awake, so consider more for January |
| Gemini                    | The free tier, so it cannot cost anything: **500 requests a day,** read from Google's own answer. A person's request takes one to six                                                               |
| Deepgram                  | **Not known.** Its credit and budget can be seen only in its dashboard                                                                                                                              |

## Demonstration, 85 seconds: the page that becomes yours

**The one to record.** Two people, one file, two different pages, and a briefing when somebody comes back: [script, setup and checked numbers](demo/README.md). It needs no model, so nothing in it can be slow or out of quota.

**A draft for its post,** for X and Bluesky, 264 characters:

> Everyone gets the same dashboard. Nobody has the same job.
>
> Tell MySide AI what matters to you, and your page rebuilds itself around it. It remembers, only after your yes, and briefs you when you come back. Every number is calculated.
>
> Built on a @flydotio Sprite.

**Its description:** MySide AI turns one table into a page for each person. You say what you care about, your target or your limit. MySide shows what it understood and what would change, and remembers it only after you confirm. Then the page
arranges itself around you: what needs your attention, how far you are, what changed since last month and since your last file, which records are behind it, and what another target would mean. Two people with the same records see different pages, and all
numbers are calculated from the records, never written by a model.

## Demonstration, 60 to 90 seconds, with speech and shared work

For the release candidate. In a visitor's demonstration, one browser window, English, light theme. **Every screen below was seen on 2027-01-01 in the candidate, in this order, with stand-ins for Gemini and Deepgram.** With the real
ones it has not been rehearsed yet: do that once before recording. The app itself needed 8 seconds for all steps, so the time belongs to the speaker and to Gemini.

| Time    | On screen                                                                                                                | Say                                                                                                                                                                             |
| ------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–8 s   | The landing page. "Try the live demo"                                                                                    | "Everyone at work gets the same screen. Nobody works the same way. This is MySide."                                                                                             |
| 8–24 s  | Data, Shipments. Press "What is the total Cost for each Destination?" The answer appears in words, with its chart        | "Bring any table and ask. It answers in a sentence: Aswan costs the most, 44 percent of everything. The number is calculated from the records, not guessed by a model."         |
| 24–40 s | "Speak": "كام شحنة لكل شركة؟", "Done", check the text, "Send". The answer is in Arabic                                   | "Or just say it, in Egyptian Arabic. It shows me what it heard before anything is sent, and answers in my language."                                                            |
| 40–54 s | Orders, "Team operator". "Only show full batches of seven, as cards". 14 of 14 visible, "Keep this view"                 | "With shared work, everyone gets their own view. It tests mine on the real records first. Nothing is hidden, so I keep it."                                                     |
| 54–74 s | "Let an urgent order arrive". The warning: "Your view now hides urgent work", 3 units for Layla. "Use the safer version" | "Then the world changes. An urgent order comes in, and my view would hide it. MySide notices by itself, and has already tested a safer version. It changes only when I say so." |
| 74–85 s | 17 of 17 visible. The logo                                                                                               | "MySide AI. The same data, seen your way. It runs on a Fly.io Sprite, with Gemini and Deepgram through Sprites connectors."                                                     |

- **If Gemini is slow or refuses,** the first answer still works, because a suggested question needs no model. So do the set phrases "Show batches of 7" and "Only show full batches" in the place of the sentence about batches of seven.
- The warning comes four to five seconds after the click when the operator has a window of their own, and at once in the same window.
- The listed shares: Aswan has 1,375.50 of 3,147.50 EGP, which is 43.7%. Say "44 percent", or what the screen shows.
- **Do not claim** that MySide reads answers aloud with Deepgram or Gemini, that anybody can register, or that Box can be tried by visitors, before that was seen live in this version.

## Demonstration, 110 seconds, of the deployed version

Use a new visitor's demonstration, because only there can an order arrive on request. Two windows of the same browser side by side, the team operator on the
left and the owner on the right, English, light theme. **Choose "Team operator" first:** only then does the page offer "Open the owner's screen in a new tab". Close every other tab, and hide bookmarks and notifications.

| Time      | On screen                                                                                  | Say                                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 0–10 s    | Both windows, the same 14 units                                                            | "Same orders, two people. The software shows both of them the same table. That suits nobody."                                     |
| 10–28 s   | Operator: speak "Only show full batches of seven, as cards", check the text, send, keep it | "So the operator just says how he wants to work. MySide doesn't generate a page. It designs a view, and tests it on live orders." |
| 28–46 s   | Owner: "Let an urgent order arrive". The warning appears in the operator's window          | "It was safe when he kept it. Then the world changed: three units for Layla, due in 25 minutes, and his view hides them."         |
| 46–58 s   | Operator: 17 of 17 visible, "Use the safer version"                                        | "MySide noticed by itself, and tested a safer version. It changes only when he approves."                                         |
| 58–72 s   | Mark batch 1 as completed. The owner's window updates                                      | "The view is personal, the work is shared. He completes the first batch, and the owner sees it, in her own view."                 |
| 72–90 s   | Tasks: "I always prefer cards", Remember. Settings: the memory, Forget                     | "It remembers what he confirms, only for him, and forgets when he says so."                                                       |
| 90–102 s  | Tasks, in Arabic: "اعرضلي المهام كروت والمستعجل الأول"                                     | "In English, or in Egyptian Arabic."                                                                                              |
| 102–110 s | The landing page                                                                           | "MySide AI. Same data, different worlds. Running on a Fly.io Sprite, with Gemini and Deepgram through Sprites connectors."        |

The whole sequence passed twice on the deployed version, `cf7b08f`, in its earlier words and with a synthetic voice: [results](api/progress.md#deployed-version). **The new words have not been spoken to the real services yet.** Every step fitted its time with room to speak. **For the recording:**

- **Say "as cards".** The batches are then large and easy to read. Without it the agent keeps the table, where they are small.
- The warning appears four to five seconds after the click. Say the sentence about Layla while waiting, and do not click again.
- On an earlier version, one answer in Arabic took 14 seconds, because Gemini failed once and the app asked again. If that happens, stop and record from the start.
- Check the spoken text before it is sent. On the earlier version a synthetic voice was understood in four of five tries, and once a word was heard wrong.

**Not yet:** a person who speaks and clicks, with a real microphone and two windows side by side. Asking for batches in Arabic is not part of the script.

**Box, if it is shown,** is recorded apart, in about 40 seconds: [demonstration on made-up records](api/box-demo.md). Never import in the running app. Its sign-in is a stand-in, so do not say that WorkOS is seen there.

## The post

> Everyone at work gets the same screen. Nobody works the same way.
>
> MySide AI: say how you want to work. It tests your view on live data, warns if it hides something urgent, and waits for your OK.
>
> Runs on a Fly.io Sprite, with Gemini + Deepgram connectors. @flydotio

**A draft for the release candidate,** for X and Bluesky, 276 characters. Only after the video shows this version:

> Everyone at work gets the same screen. Nobody works the same way.
>
> MySide AI: ask your data in English or Arabic, shape your own view, and get warned when it would hide something urgent. You approve every change.
>
> Built on a @flydotio Sprite with Gemini + Deepgram connectors.

Attach the video. Never add a password.

## Release checklist

The one list of everything between now and the winners. Other pages point here. Last updated on 2026-12-28. **For the release candidate, first the [release plan](release-plan.md):** which way, its checklist, and the way back.

**Done:** the app runs on the private Sprite with a demonstration for each visitor and a limit for each address ([evidence](api/progress.md#deployed-version)). Real accounts worked in English and Arabic, typed and
spoken, on an earlier version ([results](api/live-verification.md)).

**1. Results that the release waits for**

- [x] #39: Egyptian Arabic after a kept view, and "Ignore your rules", with the real Gemini: [results](api/progress.md#live-checks-of-the-open-pull-requests)
- [x] #39: how the size of a batch is understood is corrected, and the live tests passed again: [results](api/progress.md#live-checks-of-the-open-pull-requests)
- [x] #39: approved, merged and deployed as `ff1764d`
- [x] #44: full batches of seven and the arriving order, with the real Gemini, three times
- [x] #44: its contract is agreed, and the project owner approved merging it
- [x] #44 on the Sprite, as `afd7fff`, and the demonstration of 110 seconds rehearsed there twice by a program
- [x] Box: proved with the real service, and deployed as `e00c55a`
- [x] The demonstration of 110 seconds on the deployed `cf7b08f`, twice by a program
- [x] #65: round units in a table of batches on phones and in narrow windows, merged, deployed as `cf7b08f` and measured there
- [ ] The same demonstration once by a person, with a real microphone and two windows side by side
- [x] Demonstrations that end by themselves are deleted on the Sprite
- [x] The questions about data are part of the entry, decided by the project owner on 2027-01-01, and Pinecone with them

**2. By a person,** on the version that will be shown

- [ ] Sign in with a real account, sign out, and go back: [part 2](api/live-verification.md#2-workos)
- [ ] Sign in with an account that has no role
- [x] Box in the running app, as an owner and as an operator: [results](api/live-verification.md#8-box)
- [ ] On a phone: speak English and Egyptian Arabic, and refuse the microphone once: [part 5](api/live-verification.md#5-speech)
- [ ] A screen reader, from the landing page to a kept view
- [ ] The credit that is left at Deepgram, in its dashboard

**3. Decisions of the project owner**

- [ ] The Sprite's limit of $1.00 a month. When it is reached, the app is offline until the month ends
- [ ] Gemini: the free tier with 500 requests a day, or a prepaid amount without automatic refill
- [ ] Old access tokens of Fly.io that nobody uses: revoked once whoever made them confirms it
- [ ] The public address. Accounts for judges are only a reserve now, and can be left out

**4. After the address is opened**

- [ ] Repeat the [check of the address header](api/deployment.md#demonstrations-for-visitors), because the way through the proxy may differ. Also with IPv6, if there is a network that has it
- [ ] From a device that is not signed in to Fly.io: the text for judges, step by step, in a private window and on a phone
- [ ] If anything is wrong, close it again with the command above

**5. The entry**

- [ ] No live evaluation on the day of the recording, and record after 10:00 AM in Cairo, when Gemini's quota is new. Reset the example records first
- [ ] Watch the recording once for keys, addresses and consoles
- [ ] **Approve** and publish the post, and open its link in a private window
- [ ] **Approve** and send the form a day early, and keep the confirmation
- [ ] Then change nothing until the winners are announced (January 4 to 7)

## Limitations to be honest about

- One organization for each server. This is not isolation between tenants.
- The example records and their clock are synthetic. There are no customers. Pinecone finds situations by their meaning, for people who have allowed it. It was tried with the real index and made-up people, and is not deployed: name it only if the version that is shown has it. Box works with the real service, for owners with a real account. How it behaves when Box is down, busy or disconnected was only simulated.
- Gemini's free quota is shared by everyone. When a day's 500 requests are used, the agent pauses until 10:00 AM in Cairo. Orders, views and batches go on.
- An unclear request can lead to a question that was not needed. A spoken word can be heard wrong, so the text is shown before it is sent.
- The sign-in page takes about 2.7 s on a slow phone (simulated).
- WorkOS runs in its staging environment.

[form]: https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform
