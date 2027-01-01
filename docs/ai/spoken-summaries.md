# Spoken answers about tables

MS-D02-08, step 1. A calculated answer becomes one or two short sentences in English or Egyptian Arabic. It is a pure function: no model,
no provider, no request. Since 2026-12-31 the app reads these summaries aloud: [in the app](voice-intelligence.md#in-the-app) says how it was built and
where. `maySendOut` decides there what may be heard. The routes and the player below are the earlier proposal.

```ts
// apps/api/src/modules/speech/spoken-summary.ts
spokenSummary(answer: DatasetAnswer, { locale: "en" | "ar-EG", order? }): SpokenSummary
fieldsToKeep(summary, fieldClasses, policy = EXTERNAL_SPEECH): string[]   // The text may be sent only if this is empty.
```

| Examples | English                                                                                                       | Egyptian Arabic                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Total    | Total Open amount where Due is before 15 March 2026 and Paid is no is minus 1,250.10 euros.                   | إجمالي الـ Open amount للسجلات اللي فيها الـ Due قبل 15 مارس 2026 والـ Paid لأ: سالب 1,250.10 يورو.               |
| Points   | Average Coverage was 82.5 percent in November 2026, up 2.5 percentage points from 80 percent in October 2026. | متوسط الـ Coverage كان 82.5 في المية في نوفمبر 2026، بزيادة 2.5 نقطة مئوية، مقارنة بـ 80 في المية في أكتوبر 2026. |
| Withheld | Average Expected salary: Data, 23,000 Egyptian pounds. 2 groups are withheld, to protect single records.      | متوسط الـ Expected salary: Data، 23,000 جنيه مصري. وفيه مجموعتين قيمتها محجوبة، لحماية بيانات السجلات الفردية.    |

All eleven examples, with the facts that a listener must be able to repeat, are in `apps/api/tests/speech/listening-set.ts`.

## What it keeps to

- **Only the answer.** It says what was calculated from the evidence, not the name that a model gave the result. It calculates nothing: comparing
  values to name the highest one is the only thing that it derives, and only from all groups or an order that the server vouches for.
- **Conditions are part of the meaning,** so they are always said or, if there are more than two, pointed to.
- **Numbers** have at most two decimals, with "about" if a digit was left out. "9.75 million" is used only if nothing is lost.
- **Warnings** about missing or unreadable values, assumptions, averages of percentages, values that do not occur and unfinished periods are always said.
  The rest is in `onlyOnPage`.
- **Records are never read aloud,** only how many there are. Withheld groups are counted and not named.
- **Texts from strangers** become plain words without punctuation or markup. Links, long texts and contacts are replaced by "one named on the page", also if
  the digits are Arabic or are separated by symbols, spaces or invisible characters. So is a number whose sign or currency symbol would be lost.
- **The locale is chosen, not guessed.** For a question in Arabizi the caller passes `ar-EG`.

## What a provider may get

The first policy for every provider outside this server is `EXTERNAL_SPEECH`, by decision of the project owner on 2026-12-28:

- **Public fields only.** It holds for values, for totals, and for fields of which only the name can be heard, such as "1 record has no Salary".
- **A field that nobody has classified is personal.** So is one with a class that does not exist.
- **If it cannot be verified, nothing is sent.** `fieldsToKeep` throws without the classes or the list of what is heard. The API must treat an error like a refusal.
- **Only `text` may leave the server.** `discloses`, the dataset, IDs, field classes and the reason of a refusal are not sent to a provider, also not as metadata, tags or file names, and are not
  logged with names of fields. A refusal tells the browser only that this answer cannot be read aloud.

The names of public fields are heard as they are written. Somebody who puts a person's name or number into the name of a public column publishes it.

## For API

The browser asks with IDs only and never sends a text to be spoken:

```
POST /api/datasets/speech   { conversationId, answerId, locale }   ->  audio, or a refusal with a reason
```

1. Load the answer that is stored for this person under this ID. An answer needs an ID for that: a conversation can have several on the page.
2. Refuse if the dataset has another version, or if the access or field classes of the person changed since. Then the page has to ask again. A summary
   made from a new result could differ from what is on the page.
3. Make the summary from the stored answer, with `order` from the first sort of the stored plan.
4. Refuse if `fieldsToKeep` returns anything or throws, or if the voice cannot read `hasOtherScript`.
5. Only then send `text`, and nothing else, as a transcript and not as an instruction. Count it like other requests to providers. Store neither text nor audio.

The first plan is Deepgram for English and Gemini for Egyptian Arabic, the second with synthetic data only, because its free tier may use texts to improve the product. The page has to say this
before the first use. Deepgram's catalogue had no Arabic voice when it was checked, so an English answer with Arabic names needs another voice, or stays silent.

## For Web

- A button at each answer, with states for loading, playing, stopped and refused. Speech starts only by a click, and stops when another answer is
  asked, opened or deleted.
- Show `text` with the player, so that what is heard can be read, also by people who cannot hear it. It is plain text with mixed directions.
- `onlyOnPage` says whether to point to the rest of the answer.

## Gaps in the contract

Nothing here changes a contract. These would help, in order of use:

1. **An answer has no ID,** which step 1 above needs.
2. **An answer does not say how its groups are ordered.** Without `order`, a shortened result is never called the highest or lowest.
3. **A division names its fields, but not whether each was added or counted.** With one field it is only called "the rate from" that field.

## Limits

- The Arabic uses fixed sentences, so gender and number agree with "record" and "group", but not with every column name.
- Numbers with eight digits or more in a name are taken for contacts, unless they are written like amounts, percentages or years. So a harmless long number, such as "12500000" or a day
  in a column of texts, is only on the page. Numbers with fewer digits, digits written as words and addresses such as "omar at example" are not recognized.
- In a shortened result, a group that is not here can be equal to the one that is called the highest.
- The contract has no unit such as "1/EGP", and no currency for an unconfirmed "$". Such an answer is refused before it gets here.
- A short name that reads like a claim, such as "Total is 9", is still a name. It comes after the name of its field, and never as a sentence.
- Up to three groups, two compared groups, two results and two conditions are said. Many warnings still make a long note.
- Nobody has listened to it: no voice was used. The sentences need a review by a native speaker, then the listening set with each voice.
