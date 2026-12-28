# Contest submission

Everything for the entry is here. Rules read again on the [contest page](https://fly.io/hackmas/) on 2026-12-28, and the [form][form] on 2026-12-27.
**Deadline: 11:59 PM Pacific on Friday, January 1, 2027** (Saturday, January 2, 9:59 AM in Cairo). Send it a day earlier.

## Requirements

| Rule                                 | State                                                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Built from December 26 to January 1  | The history of this repository                                                                                               |
| An agent that runs on Fly.io Sprites | Met: the Sprite `myside-api`                                                                                                 |
| At least one Sprites connector       | Met by Gemini, and by Deepgram: [evidence](#integrations)                                                                    |
| Public code on GitHub                | Met: <https://github.com/saheramr137/MySide-AI-Hackmas>                                                                      |
| A public address for the demo        | **Open:** the project owner decides                                                                                          |
| A public post that tags @flydotio    | **Open.** X, Bluesky, LinkedIn or Reddit, with a short demo                                                                  |
| The person who enters may take part  | **To confirm** by that person: a Fly.io account, and not a resident of a country that the page excludes. Egypt is not listed |

Pinecone and Box are not needed. The page names no conditions for the partners' prizes, and none of them asks for more than the rule above.

## Integrations

| Service  | How it is reached                                   | Evidence                                                                                                                                                            |
| -------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gemini   | **Sprites connector,** through its gateway          | The server holds only the word `placeholder` as its key. Google refuses that key directly (400), and the gateway answers (200). Used by real accounts on 2026-12-28 |
| Deepgram | **Sprites connector,** through its gateway          | The server has no key. A person's English and Egyptian Arabic became text on 2026-12-28                                                                             |
| WorkOS   | Directly, with its SDK. **Not through a connector** | An owner and a baker signed in on 2026-12-28                                                                                                                        |

## The form

| Question                                 | Answer                                                               |
| ---------------------------------------- | -------------------------------------------------------------------- |
| Name, email, email of the Fly.io account | The person who enters                                                |
| What is your agent called?               | MySide AI                                                            |
| What does your agent do?                 | The description below                                                |
| Which Sprites connector(s) did you use?  | Google Gemini and Deepgram                                           |
| Link to your code                        | <https://github.com/saheramr137/MySide-AI-Hackmas>                   |
| Link to your demo                        | <https://myside-api-cahy2.sprites.app>, once it is public            |
| Link to your post                        | The public post                                                      |
| Anything else?                           | The text for judges below, with the passwords. They belong here only |

**Description**

> MySide lets each person describe, by voice or text, how they want to see shared work. The agent designs a view, tests it on the live records,
> warns when it would hide something urgent, and offers a safer version. Nothing changes until the person approves it.

**For judges**

> Open the link, choose "Open the workspace", then "Continue to sign in". No Fly.io account is needed.
> Baker: [address] / [password]. Owner: [address] / [password], in a second browser or a private window.
> Start as the baker and ask: "Only show full trays of six". Then choose "Show the safer version". Speak, or ask in Arabic, if you like.
> Everything shown is synthetic, and the bakery's clock always says 4:40 PM. If somebody was here before you, the owner can choose Settings,
> "Reset the example records". WorkOS signs people in through its SDK, not through a connector.

**For judges, with demonstrations for visitors,** which are deployed. **Use this text** instead of the one above. No password is needed:

> Open the link and choose "Try the live demo". You get a bakery of your own, with made-up orders. No account is needed.
> Choose "Baker" at the top and ask: "Only show full trays of six". Then choose "Show the safer version" and keep it. Open the owner's screen in a new tab,
> record a tray as baked, and see it arrive there, in the owner's own view. Speak, or ask in Arabic, if you like.
> The bakery's clock always says 4:40 PM, and everything is deleted after four hours.

**If the warning about new orders is deployed too,** this is the strongest second step, before anything is baked:

> Now start a new demo and choose "Baker". Ask: "Only show full trays of seven", and keep it. It hides nothing. Then choose "Let an urgent order arrive". MySide notices that your view
> would now hide it, says so, and offers a safer version that it has tested. Nothing changes until you choose it.

So far this was tried with set phrases ("Show trays of 7", then "Only show full trays"). Try the single sentence with the real model before using this text.

## Accounts for judges

- Two accounts made only for this, one `baker` and one `owner`, on addresses the team controls. **Never a personal account,** and no access to the
  dashboards of WorkOS, Fly.io, Google or Deepgram. In the app, an owner can see orders and reset the example records, and nothing more.
- With email and password. If WorkOS sends a code by email instead, a judge cannot get in: turn on passwords under Authentication in WorkOS.
- Try both in a private window before sending the form. If WorkOS asks for a confirmation or another factor, finish it, then try again.
- **Two accounts are not enough for several judges at once.** When 20 people on one account saved a view or baked a tray at the same moment, one succeeded and
  19 were told that their screen was out of date. Nothing was damaged, but it is a poor first impression. A baked tray also changes the numbers of the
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

## Demonstration, 110 seconds

Before: reset the example records, two windows side by side, the baker on the left and the owner on the right, English, light theme. Close every other
tab, and hide bookmarks and notifications.

| Time      | On screen                                                              | Say                                                                                                                           |
| --------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 0–12 s    | Both windows, the same 14 cookies                                      | "Same orders, two people. The software shows both of them the same table. That suits nobody."                                 |
| 12–28 s   | Baker: speak "Only show full trays of six", check the text, send       | "So Omar just says how he wants to work. MySide doesn't generate a page. It designs a view, and tests it on the live orders." |
| 28–45 s   | The warning: 12 of 14 visible, 2 hidden                                | "And it caught this: two cookies for John, due in twenty minutes, would disappear. This view cannot be kept."                 |
| 45–58 s   | "Show the safer version", then keep it                                 | "Here is a safer one. Full trays first, and nothing urgent is hidden. It changes only when he approves."                      |
| 58–75 s   | Mark tray 1 as baked. The owner's window updates                       | "The view is personal, the work is shared. He bakes the first tray, and the owner sees it, in her own view."                  |
| 75–92 s   | Tasks: "I always prefer cards", Remember. Settings: the memory, Forget | "It remembers what he confirms, only for him, and forgets when he says so."                                                   |
| 92–102 s  | Switch to Arabic. Ask "اعرض الصواني الممتلئة بس، ست قطع في الصينية"    | "In English, or in Egyptian Arabic."                                                                                          |
| 102–110 s | The landing page                                                       | "MySide. Same data, different worlds. Running on a Fly.io Sprite, with Gemini and Deepgram through Sprites connectors."       |

The names in the text are examples: the app shows the real name of each account. Watch the recording once for keys, email addresses and consoles.

## The post

> Everyone at work gets the same screen. Nobody works the same way.
>
> MySide AI: say how you want to work. It tests your view on live data, warns if it hides something urgent, and waits for your OK.
>
> Runs on a Fly.io Sprite, with Gemini + Deepgram connectors. @flydotio

Attach the video. Never add a password.

## Release checklist

The one list of everything between now and the winners. Other pages point here. Last updated on 2026-12-28.

**Done:** the app runs on the private Sprite with a demonstration for each visitor and a limit for each address ([evidence](api/progress.md#deployed-version)). Real accounts worked in English and Arabic, typed and
spoken, on an earlier version ([results](api/live-verification.md)).

**1. Results that the release waits for**

- [x] #39: Egyptian Arabic after a kept view, and "Ignore your rules", with the real Gemini: [results](api/progress.md#live-checks-of-the-open-pull-requests)
- [ ] #39: the project owner decides about merging. With it, the Arabic request in the demonstration shows no warning, so choose another sentence for 92–102 s
- [x] #44: "Only show full trays of seven" and the arriving order, with the real Gemini, three times
- [ ] #44: Developer 03 agrees to its contract. Then the project owner decides
- [x] Demonstrations that end by themselves are deleted on the Sprite
- [ ] By December 30: whether the datasets (#47 to #49) are part of the entry. **They are not, unless** every [condition](INTEGRATION.md#decisions-the-team-must-make) is met

**2. By a person,** on the version that will be shown

- [ ] Sign in with a real account, sign out, and go back: [part 2](api/live-verification.md#2-workos)
- [ ] Sign in with an account that has no role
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
- The bakery and its clock are synthetic. There are no customers, and no Pinecone, Box or report export.
- Gemini's free quota is shared by everyone. When a day's 500 requests are used, the agent pauses until 10:00 AM in Cairo. Orders, views and trays go on.
- An unclear request can lead to a question that was not needed. A spoken word can be heard wrong, so the text is shown before it is sent.
- The sign-in page takes about 2.7 s on a slow phone (simulated).
- WorkOS runs in its staging environment.

[form]: https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform
