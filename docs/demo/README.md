# The demonstration: one file, two people, two different pages

In English, in under 90 seconds. Everything in it is the product itself: no answer is prepared, no model takes part, and every number is calculated from
[demo-orders.csv](demo-orders.csv), 909 made-up orders that [make-demo-orders.mjs](make-demo-orders.mjs) writes, always the same. What the page says is also checked by `personal-briefing.spec.ts`.

## Before recording

1. A server with two people who share the data. On a computer, the two built-in people are enough: Mona, the owner, and Omar, a team operator. With real accounts, an owner and a team operator of the same organization.
2. As Mona, import the file with the title "Furniture orders", set each column to "Internal", and tick "Share this data". Once is enough.
3. Two windows of different browsers or profiles, side by side, English, light theme, both on "Furniture orders".
4. If one of them has said something before: "What I remember", "Forget everything", and choose everything.

**A visitor's demonstration cannot import files.** There, the same steps work on the example "Personal expenses": "My monthly amount limit is 9,000 EGP. I look at it by category. I prefer charts."

## 85 seconds

| Time    | On screen                                                                                                                        | Say                                                                                                                                  |
| ------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 0–7 s   | Both windows: "At a glance", the same cards                                                                                      | "Same data, same dashboard, two people who need different things. That's every tool we use."                                         |
| 7–22 s  | Mona types: "I care about profit more than revenue. My monthly profit target is 150,000 EGP. I prefer short answers and charts." | "So Mona just tells MySide what matters to her. It shows what it understood and what would change."                                  |
| 22–36 s | "Yes, it's complete", "Remember and apply". The page becomes hers: 11,977 EGP short of her target                                | "It even asks what no computer can know: is December complete? Then the page rebuilds itself around her."                            |
| 36–48 s | "Show the biggest change". Store, −23,131 EGP. Press it: the records                                                             | "Her store lost 42 percent of its profit. Every number leads to the records behind it. The AI never makes one up."                   |
| 48–58 s | "Change view", Goal. Drag the target to 138,000, then "Cancel"                                                                   | "What if the target were lower? She can try it. Nothing is saved until she says so."                                                 |
| 58–72 s | Omar types: "I track revenue and units by city. My quarterly revenue target is 2 million. I prefer tables." Complete, remember   | "Omar has the same records. He cares about revenue, by city, in tables. He is 198,837 above his target. Same truth, different page." |
| 72–80 s | Mona: the first page. "My Side", with her finding before she asks anything                                                       | "Tomorrow she comes back, and MySide already knows what she wants to know."                                                          |
| 80–85 s | "What I remember", with Edit, Pause and Forget. The logo                                                                         | "She can see, change or forget all of it. MySide AI: the same data, seen your way."                                                  |

**A person has not rehearsed or timed it yet.** A program has gone through every step.

## The numbers, added up without the product

| What                                            | Value                       |
| ----------------------------------------------- | --------------------------- |
| Profit in December and November 2026            | 138,023 and 139,236 EGP     |
| Revenue in December and November 2026           | 788,395 and 725,586 EGP     |
| Profit of Store in December and November        | 32,195 and 55,326 EGP       |
| Revenue in the fourth and third quarter of 2026 | 2,198,837 and 1,906,971 EGP |

## Say only this

- **True:** it remembers what somebody confirms, for that person alone, in new conversations and after signing in again. Its numbers are calculated. It says what changed since the last file when somebody opens the page. What it offers are questions, and no advice.
- **Not true, so do not say it:** that it predicts anything, knows why something changed, watches in the background, sends messages, or learns by itself from what people do with their data.
- Other English than the sentences above is mostly understood without a model. What is not goes to Gemini, which **has not been tried with this yet**. In the recording, use the sentences above.
