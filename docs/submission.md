# Contest submission checklist

Read from the [contest page](https://fly.io/hackmas/) and its [form][form] on 2026-12-27. **Deadline: 11:59 PM Pacific on Friday, January 1, 2027**
(Saturday, January 2, 9:59 AM in Cairo). Send it a day earlier.

## Requirements

| Rule                                 | State                                                                                                                  |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Built from December 26 to January 1  | The history of this repository                                                                                         |
| An agent that runs on Fly.io Sprites | Done: `3974b3c` runs on `myside-api` since 2026-12-28                                                                  |
| At least one Sprites connector       | Done: Gemini, and Deepgram, answered this version through their connectors. [What was tried](api/live-verification.md) |
| Public code on GitHub                | Public                                                                                                                 |
| A public address for the demo        | **Open.** It is private today                                                                                          |
| A public post that tags @flydotio    | **Open.** X, Bluesky, LinkedIn or Reddit, with a short demo                                                            |
| The person who enters may take part  | Not open to residents of some countries: read the list on the page                                                     |

Several entries are allowed, one form for each. A video is welcome, and "won't actually affect your score".

## How judges get in

The form asks for a public address, and everything behind the landing page needs an account of our WorkOS organization. Without one, a judge
sees only the landing page. **The project owner decides this before opening the address.** Recommended, and it needs no new code:

1. In WorkOS, turn on sign-in with email and password.
2. Create two accounts only for judges, on addresses that the team controls, with the roles `owner` and `baker`. Sign in once with each, so that
   no email has to be confirmed later.
3. Write both in the last question of the form. Never in this repository, the post or the video.
4. Delete both accounts after the winners are announced.

Everyone who uses such an account shares its view, memories and [limits](contracts.md#limits), and any owner can reset the example
records. The data is synthetic, so nothing is at risk.

## The form

| Question                                 | Answer                                                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name, email, email of the Fly.io account | The person who enters                                                                                                                                |
| What is your agent called?               | MySide AI                                                                                                                                            |
| What does your agent do?                 | See below                                                                                                                                            |
| Which Sprites connector(s) did you use?  | Gemini. Add Deepgram **only** if [speech](api/live-verification.md#5-speech) has passed. WorkOS is used too, but not through a connector             |
| Link to your code                        | <https://github.com/saheramr137/MySide-AI-Hackmas>                                                                                                   |
| Link to your demo                        | <https://myside-api-cahy2.sprites.app>, once it is public                                                                                            |
| Link to your post                        | The public post, which must open without an account                                                                                                  |
| Anything else?                           | The accounts for judges, and: "Start as the baker and ask: Only show full trays of six." Say that the data is synthetic, and that the clock is fixed |

> MySide lets each person describe, by voice or text, how they want to see shared work. The agent designs a view, tests it on the live records,
> warns when it would hide something urgent, and offers a safer version. Nothing changes until the person approves it.

Remove "by voice or" if speech has not passed.

## In this order

1. [x] Put the final version on the Sprite: [deployment](api/deployment.md#update-a-running-sprite)
2. [ ] Pass the [live verification](api/live-verification.md) with the address still private. What is left there needs a person
3. [ ] Set a quota or budget for the Gemini and Deepgram keys with each provider
4. [ ] Create the accounts for judges
5. [ ] **Owner's decision:** open the address
6. [ ] From a device that never signed in to Fly.io, open the address and sign in with each judge's account
7. [ ] Reset the example records, and record the [demonstration](demo.md) in under two minutes
8. [ ] Check the video: no key, email address, console or other tab is visible
9. [ ] Publish the post, tag @flydotio, and open its link in a private window
10. [ ] Send the form, and keep a screenshot of the confirmation
11. [ ] Leave the app running, unchanged, until the winners are announced (January 4 to 7)

**Do not claim** Pinecone, Box, report export, isolation between tenants, or customers. None of them exists.

[form]: https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform
