# Voice intelligence

MS-D02-08, step 3A. What the app may say aloud, in which voice, and how a provider of speech is asked. The code is in `apps/api/src/modules/speech`.

**In use since 2026-12-31,** in a copy of `local/ms-d02-11-integration-hardening` that waits for the owner's review: answers about data, kept views and the
assistant's previews can be listened to. What was built is under [in the app](#in-the-app). The parts "For API" and "For Web" further down are the proposal
that it follows. **No real voice of a provider has been called from the app yet.** Voices of Windows have read answers in both languages in Chrome, with the volume at zero:
their beginning and end were measured, and nobody has listened to them yet.

## In the app

```text
page: { conversationId, answerId } | { viewId, datasetVersion } | { previewId }     never a text
  -> POST /api/speech/words   the words that may be read, or { kind: "silent", reason }
  -> POST /api/speech/audio   the sound of a provider, or the same silence as JSON
```

| Part                             | What it does                                                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `subjects.ts`                    | Finds what the ID names, for this person and as of now. Session, access, version of the data and classes of the columns are looked up again     |
| `speech.routes.ts`               | The three routes. `GET /api/speech/voices` lists only voices that this server may ask                                                           |
| `integrations/deepgram/speak.ts` | `POST /v1/speak` of Deepgram, English                                                                                                           |
| `integrations/gemini/speak.ts`   | Speech of Gemini, Egyptian Arabic and English. It counts against the same daily and per-minute budget as questions                              |
| `features/speech` (web)          | "Listen" and "Stop", the words with whose voice it is, and the settings: sound on or off, reading new answers aloud, language, a voice for each |

- **What may leave the server** is decided by `maySendOut` alone: made-up records with public columns. Nothing that anybody has imported ever goes to a provider, and no setting changes that.
- **What somebody has imported can be read by their own device** since task 2K, if all of this is true: they pressed "Listen", the browser has a voice for the language that says it works there, and the
  server has checked their session, access and version, as for the page. [Why this is no new disclosure, and what is left out](#imported-data-read-by-the-device).
- **Voices of providers are off** until `SPEECH_OUTPUT` names them (`deepgram`, `gemini`), because they cost quota. A key alone does not switch them on.
- **Voices of the device** are used only if the browser says that they work without a network (`localService`). If there is none for the language, the page says
  so and shows the words. A person who picks one is never passed on to a provider.
- If a provider fails, a voice of the device reads the same words, and the page says whose voice it is. There is no second try with another provider.
- Nothing sounds by itself: reading new answers aloud is off until a person switches it on. Only one thing speaks at a time. Sound is not stored anywhere, so hearing an answer of a provider again asks for it again.
- **Speaking and listening take turns:** a recording ends what is being read, and nothing starts before it is over.
- An answer is read in the language of the question, also if the page is in the other one, unless a language is chosen in the settings.
- A voice of the device that does not begin within ten seconds is given up, and the page says so.
- What the person prefers stays in their browser, because `Preferences` has no place for it yet.

### Imported data, read by the device

Until task 2K, imported data was silent everywhere. The server had refused the words for it, also to a voice that sends nothing. This is what was weighed:

| Question                                | Answer                                                                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Does the browser get anything new?      | No. The same person has the same answer on the page, after the same checks. The words are made from it, and sent only for `onDevice: true`, marked `onlyOnDevice`              |
| Can it reach a provider by mistake?     | `/api/speech/audio` does not know `onDevice`, refuses a request with it, and still applies `maySendOut`. The page gives marked words only to a voice of the device             |
| Which voices count as "on the device"?  | Only those that the browser calls local (`localService`), whose name does not say "Online", "Cloud", "Network" or "Google". Just before speaking, the voice is looked up again |
| Android?                                | Left out. Browsers there call every voice local, also those for which the system asks a server                                                                                 |
| Who else in the room hears it?          | Nobody can know, so it is never read on its own, also if new answers are. Each time takes a press                                                                              |
| Shared records of a team, and examples? | As before. Previews of real shared records, and private columns of the examples, stay on the page                                                                              |

**What this relies on:** the word of the browser and the operating system that a local voice is local. MySide cannot prove that. Whoever wants certainty presses "Listen" with the network off, or mutes the voice.

## How it works

```text
validated result --> spokenPreview / spokenOutcome --> text + what can be heard in it | text_only
                 --> speak: voice, clearance, provider --> audio | text_only
```

| File                | What it does                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `spoken-outcome.ts` | Says what a tested change would do. It knows no kind of work: the caller brings the word for its records |
| `spoken-preview.ts` | Takes the answer of `POST /api/agent/preview`. The only file that knows tasks, orders and units          |
| `disclosure.ts`     | `maySendOut`: whether a text may go to a provider                                                        |
| `voices.ts`         | The voices, what was tried with each, the preferences of a person, and the choice                        |
| `speak.ts`          | The interface for providers, failures, waiting, cancelling, and the way back to the text                 |

```ts
const spoken = spokenPreview(previewResponse, "ar-EG");
const result = await speak(spoken, { clearance, preferences, trigger: "click", providers, signal });
// { kind: "audio", audio: { type, chunks } } or { kind: "text_only", reason }
```

A blocked view, from the fixtures:

> This view can't be used, because it would hide work due within 30 minutes or overdue, in 1 order. It would show 12 of 14 units. A safer version has been
> checked and can be used instead. It would show all 14 units. Nothing has changed yet.

> العرض ده ماينفعش يتطبق، عشان هيخفي شغل معاده خلال 30 دقيقة أو فات، في طلب واحد. هتشوف 12 من أصل 14 وحدة. فيه بديل أكتر أمانًا اتجرّب وتقدر تستخدمه، وساعتها هتشوف الـ 14 وحدة كلهم. لسه مفيش أي تغيير اتطبق.

## What it says

- **Only checked results.** A preview is validated again, and numbers that contradict each other are refused. Nothing is added up.
- **Warnings first,** then the numbers, then a safer version if one was tested, and always that nothing has changed yet.
- **Also said:** that a view is only for now, and that no AI answered.
- **Never said:** names, titles, times, IDs, a question that a model wrote, a suggestion for the memory, or the number of a confirmed limit.
- **Another workspace** calls `spokenOutcome` with its own counts and words. A word has to be one to three words in the letters of the language, or nothing is
  spoken. A word that a person wrote also needs its field in `fields`, so that it is private until classified.

## What a provider may get

`maySendOut` says yes only if all of this holds, and otherwise no, without a reason:

- The server vouches that the records are made up (`records: "synthetic"`).
- Every field that can be heard is classified as `public`. One that is missing in `classes` is private. The module has no list of public fields of its own.
- The text has at most 1,000 characters, and no markup, directions for a voice in brackets, or invisible characters.

A count of real tasks or orders is therefore never sent. Allowing that would be a decision of the project owner, and a change of this rule.

## Voices

What was tried is from the evaluation of 2026-12-28 with made-up texts about tables. "Tried" means that complete sound came back. No review by a native
speaker is recorded.

| ID                          | Provider and model                  | Tried                               |
| --------------------------- | ----------------------------------- | ----------------------------------- |
| `ar-eg-advisor-5`, default  | Gemini, `gemini-3.8-flash-lite-tts` | One text, at once and streamed      |
|                             | Gemini, `gemini-3.8-flash-tts`      | Three texts, at once                |
| `ar-eg-techagent-3`         | Gemini, `gemini-3.8-flash-lite-tts` | **Never**                           |
|                             | Gemini, `gemini-3.8-flash-tts`      | Three texts, at once                |
| `aura-2-athena-en`, default | Deepgram                            | Three texts, and one failed request |
| `aura-2-neptune-en`         | Deepgram                            | Four texts                          |

- Flash-Lite is preferred. `chooseVoice` still takes only a model that was tried with the voice, so `ar-eg-techagent-3` uses Flash until Flash-Lite is tried and noted.
- Deepgram was never streamed. Its answers took 1.6 to 10.6 seconds to begin, and up to 17.4 in all. Gemini Flash-Lite began after 0.8 seconds when streamed.
- An English voice does not get Arabic letters. The Arabic ones have read English names.
- **Preferences:** `muted` stops all sound, `autoplay` is off until switched on, and there is one voice for each language. A voice of another language is refused, not replaced.

## For a provider's adapter

An adapter is a `SpeechProvider` in `apps/api/src/integrations`. It gets the text, the chosen voice and a signal, and must:

- read the text as a transcript, never as an instruction, and send nothing else: no user, dataset or conversation;
- stop its request when the signal is aborted, try once, and refuse redirects as `integrations/deepgram/transcribe.ts` does;
- answer with the media type and the parts as they arrive, or one part. Sound without a header needs its rate in the type;
- throw a `SpeechError` with one of its kinds, and log neither text, sound nor the provider's answer;
- opt out of training at Deepgram (`mip_opt_out`), and ask Gemini not to store the exchange (`store: false`).

`speak` itself ends the waiting after 30 seconds, also if an adapter ignores the signal, and stops after 8 MB. The time that a listener takes does not count.

## For API

```text
POST /api/agent/speak   { previewId, locale, trigger }   ->  audio | 200 with { kind: "text_only", reason }
```

1. Load the preview that is stored for this person. The browser never sends a text to be spoken. Refuse if the records have changed since.
2. Make the text with `spokenPreview` from the same answer that the page shows. The store keeps the views, but not yet `withoutModel` and `temporary`: they are needed too.
3. Decide `clearance` on the server: `"synthetic"` only for a visitor's demonstration, or if every record is one of the app's examples. Never from the request.
4. Call `speak` with a signal that ends when the browser disconnects, and pass the parts on as they arrive, with `Cache-Control: no-store`.
5. Count each call in the budget for providers before it is sent, and limit it for each person.
6. Tell the browser only that this answer stays silent. `not_cleared` and `authentication` are for the server.

## For Web

- A button at the answer, with states for waiting, playing, stopped and silent. A click on "stop", a new request or leaving the page aborts the request.
- The page always shows the result itself. When the voice stops or fails, nothing is lost.
- Settings for mute, a voice for each language, and playing without a click. Browsers may still refuse sound before the first click.
- Say before the first use that made-up texts go to Deepgram or Google.

## Contracts that are needed

Nothing here changes one. Before a route is built, these need the agreement of the API and Web areas:

1. The request and the silent answer of the route above.
2. `VoicePreferences` in `Preferences`. The schema in `voices.ts` then moves to `packages/contracts`.
3. Whether the server has speech for each language, in `AgentStatus`. `speech` means recording there.

## Together with #60

#60 says answers about datasets, and this says everything else. Nothing is written twice: this branch has no wording for datasets, and #60 has no voices or providers. The files
have different names, and a `SpokenSummary` of #60 can be passed to `speak` as it is. When both are on `main`:

- `maySendOut` takes the place of `fieldsToKeep` and `EXTERNAL_SPEECH`: the same rule for classes, and also made-up records only.
- `SpokenLocale` is defined in `voices.ts` and in #60's `wording.ts`. Keep one.
- A summary with Arabic names in English stays silent.

## Before it can be deployed

- The owner of the adapters, and the project owner's yes to sending made-up texts to each provider.
- A budget for speech. The free tier of Gemini may use texts to improve the product, so it is for made-up records only.
- Deepgram and Gemini keys or connectors that allow speech, on the server only.
- One listening test with each voice. The Arabic was polished after a review in writing, but the sentences of this branch have not been heard yet.
- `ar-eg-techagent-3` with Flash-Lite, and Deepgram streamed, if they are wanted.

## Limits

- Only the answer to a request is covered. A kept view that becomes unsafe, a completed batch and an import are not.
- A question of the agent is not read aloud, because a model wrote it.
- The arrangement of a view, such as "as cards, urgent first", is only on the page.
- The Arabic is Egyptian, while the interface is in standard Arabic. The caller chooses the language of the voice.
- Whoever cancels has to abort the signal. Sound that nobody begins to read is otherwise ended by nothing but the provider.

## What can be shown today

Without any key: open "Shipments" among the examples, choose "How many records are there for each Destination?" and press "Listen". On Windows 11 with the
Arabic speech pack, "Microsoft Hoda" reads Egyptian Arabic and "Microsoft David" English. With a key and `SPEECH_OUTPUT`, the same button uses the provider.
