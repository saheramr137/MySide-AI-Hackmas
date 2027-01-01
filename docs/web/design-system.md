# Design system

The standard for every screen, including ones that do not exist yet. Tokens live in
`apps/web/src/styles/index.css`, which is the source of truth for values.

**Character:** a calm place for your own records, with somebody at your side who works in the dark and shows the result in the light. It has the violet and
pink light of the [public pages](#public-pages), and none of their size: in the workspace the records are the largest thing. Linear, Attio, Notion, Figma,
Airtable and Raycast set the quality bar; do not copy their interfaces.

**The idea: paper is for your records, night is for MySide, and the orange point is you.**

- **Paper** (`card`) holds what is true: records, answers, settings.
- **Night** (`night`) is where MySide works: the conversation, and the bar on which something waits for a decision. Whatever is on night has not been
  decided yet or was said, and changes nothing.
- **The orange point** (`point`, `you`) stands for the person: the option they have chosen, their own words, the step that waits for them. It never warns
  and never decorates. It is never the only sign of a state either: on white its contrast is 2.9:1, so there is always a shape, a word or an attribute too.

**One mark per unit.** Every real unit of work is one dot (`Units`). The same dots count what is completed, fill a batch, and show what a view would hide.
Quantities come from data, always; a dot that stands for nothing is a defect. An order keeps its colour while others finish.

## Four states that must never look alike

| State      | What it is                     | How it looks                                                                                        |
| ---------- | ------------------------------ | --------------------------------------------------------------------------------------------------- |
| Asking     | Words go to MySide             | The night panel. The person's words carry the orange point                                          |
| Previewing | A view that is tried, not used | The page has a violet ring, a "Preview" badge, the steps, and the edge of a blind (`strips`)        |
| Deciding   | One answer is needed           | A night bar at the bottom of the page (`DecisionBar`), whose main button ends with the orange point |
| In use     | The view that this person sees | Plain paper. "In use" in green beside its name, with "Restore original view"                        |

## Tokens

Use a token utility such as `bg-card`. Raw colours, Tailwind's palette and physical directions (`ml-`, `text-left`) fail lint, and utilities outside the
scales below do not exist.

| Token                        | Use                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `background`                 | Behind the page, always with `lit-canvas`                                                               |
| `card`                       | The page of the workspace, cards, inputs                                                                |
| `subtle`, `muted`, `accent`  | Table heads and quiet notices; wells; hover and the current place                                       |
| `muted-foreground`           | Secondary text                                                                                          |
| `border`, `input`            | Separation; the edge of something to fill in or choose (3:1)                                            |
| `strong`                     | The main action: ink on paper, white on night. One for each decision                                    |
| `primary`                    | Links, focus, the ring of a preview, and the first series of a chart                                    |
| `you`                        | The orange point, and the initial of the person. Nothing else                                           |
| `light-violet`, `light-pink` | The two lights: on night, in `WorkingLight`, and around the box that a person types in                  |
| `proposed`                   | The head of a proposal                                                                                  |
| `urgent`, `urgent-surface`   | Due soon, hidden, or a question that keeps something from being calculated                              |
| `safe`, `safe-surface`       | Tested and in use, or kept                                                                              |
| `destructive`                | Something failed, or cannot be undone. Not for risks                                                    |
| `unit-1` to `unit-4`         | Whose unit it is and the series of a chart, only through `seriesColor`; text on it is `unit-foreground` |

- **Themes:** define every token in both. Never write `dark:` in a feature; if it seems necessary, a token is missing. `night` sets the tokens of the dark
  theme for what is inside it, in the light theme too, so components need no version for it.
- **Meaning is never colour alone.** Add an icon and words.
- **Type:** Instrument Sans for Latin and Readex Pro for Arabic, chosen per character by the font stack. Titles use its narrower width:
  `heading-page` for the one title of a page, `heading-lead` for a question and the welcome, `heading-section`, `heading-statement` for what matters now,
  and `figure` for a large number. Below them `text-base` body, `text-sm` secondary, `text-xs` badges. Weights 400, 500 and 600. Sentence case.
  Use `tabular-nums` for numbers in columns.
- **Large type is set per script** in the tokens: Arabic gets a smaller size, more line height and no letter spacing. Never add `tracking-*` or `leading-*`.
- **Shape:** the page, the night panel, cards and forms `rounded-xl`, list rows `lg`, inputs `md`. Everything that is pressed is a pill. One circle
  or point for each thing it stands for.
- **Elevation:** borders separate. `shadow-raised` is for the page of the workspace, `shadow-popover` for what lies over it, `shadow-proposed` for a preview,
  `shadow-unit` for a unit that can be handled. Buttons and cards have none.
- **Light:** `lit-canvas` lies behind the page and `night` has its own at the lower edge. Both stand still. Only `lit-edge` answers a person: it shows the
  two lights around the box they type in, and around an answer while it is read aloud.
- **Space:** `--gutter` is the one edge that a page's header, body and bars share. 8 within a group, 16 within a card, 32 between sections.
- **Very large screens:** the root size grows a little from 2560 px and again from 3200 px. Content is never stretched to fill a screen.

## Components

Reuse these before writing anything new. shadcn/ui is the only component source; restyle what it generates to these tokens and delete variants nobody uses.

| Component                    | Rule                                                                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PageHeader`, `PageBody`     | Every page. One title, a note about it, its actions. The title takes the focus when the control that was used is gone                                                                            |
| `Button`                     | One `default` for each decision; `outline` beside it; `ghost` in toolbars; `link` in text; `danger` only to confirm what cannot be undone. Sizes include the touch target, so never set a height |
| `Point`                      | At the end of the main button when it is the person's turn. It opens into the sign of what the button does                                                                                       |
| `segments`, `Switch`         | A choice between a few, all in sight; something that is on or off at once                                                                                                                        |
| `SelectButton`, `select`     | A longer list. It is always the browser's own                                                                                                                                                    |
| `Popover`, `Sheet`           | Details beside what they belong to; secondary surfaces on small screens                                                                                                                          |
| `Badge`                      | A fact about its neighbour: `neutral`, `urgent`, `safe` or `preview`                                                                                                                             |
| `Notice`                     | All feedback in a page: what happened, then what it means or what to do                                                                                                                          |
| `StatePanel`                 | A page with nothing to show: one sign, what is so, and the way on                                                                                                                                |
| `Steps`                      | Where something stands: the orange point is at the step that waits for the person                                                                                                                |
| `DecisionBar`                | Where a person decides. It stays in sight however long the page is                                                                                                                               |
| `Units`, `Slots`, `Coverage` | Quantities and containers. Always with the number in text                                                                                                                                        |
| `WorkingLight`               | Something is being worked out. The words beside it say what                                                                                                                                      |
| `BrandMark`, `Wordmark`      | The official mark and name, at a restrained size. They never move, are never drawn anew and are never a pattern                                                                                  |
| `Initial`                    | A person, by the first letter of their name                                                                                                                                                      |
| `focus-ring`                 | The one focus style, on everything interactive                                                                                                                                                   |

## Layout

- **From 1024 px:** the sidebar on the lit canvas, the page, and MySide beside it at night. Each scrolls alone, and the window never does. The sidebar and the
  conversation can be put away. What is in a panel sits in a `relative` box, so that hidden texts (`sr-only`, which are absolute) scroll with it.
- **Below:** the name and the search above, one page, the ways to other pages at the bottom, and over them the dark bar that opens the conversation.
- **The sidebar** has the person's own pages, then "Team workspace" with orders and tasks for those who share them, then the views they kept and their data. An empty group is not shown, and nothing that they may not open.
- **The search** (Ctrl K) knows every page, everything the person has kept or brought, and what can be done from anywhere. Only what exists. What is typed
  while a page loads is not lost.
- The workspace is a container (`@container`). Its content responds to its own width (`@2xl:`), not the screen's.
- **Page order:** the title, one sentence about it, what matters now, the records. Never a row of statistics that nobody asked for.
- Leave space empty rather than fill it. Text keeps to about 65 characters a line (`PageBody reading`).
- **A row of cards is one ruled sheet**, not cards that float (`Overview`). No card inside a card.
- **Words in a table stay whole.** A column is as wide as its longest word, and the table scrolls in its own box. Only what has no spaces for 25 characters, such as an address on the web, may break anywhere (`CellText`).
- **Long names and enlarged text** are normal content. Let text wrap, let a group of buttons wrap before one shrinks below its words, and never fix the height
  of something that holds text.
- **Before the workspace** (`EntryFrame`): one column on paper, and from 1024 px the picture of the opening beside it, with the shadows of the people in it.

**Right to left:** logical classes only; `rtl:-scale-x-100` on icons that point; `<bdi>` around data; `dir="auto"` on free text. Numbers and times come from
`useI18n`. Arabic counts use `units`, which handles the dual and plural forms.

**Forms:** label above, always present (visually hidden only for the composer). Hint below. An error replaces the hint, uses `text-destructive` with an icon,
says how to fix it, and is linked with `aria-describedby`. Never clear what a person typed. A form that opens in place takes the focus, and gives it back.

**Settings:** ruled rows on one page, a heading beside each group. A choice applies at once; a value that a person must confirm has its own Save button and
says what was saved, in place of the hint. Settings that belong to shared records are shown only to people who have them.

**Feedback:** loading keeps the final layout. Empty says what will appear. Failure offers the next step. A page that fails as a whole becomes `ErrorPage`:
what happened, two ways on, and no technical details. Confirm by showing the changed thing, not with a toast. A change to shared records is also named for
everyone who has them open (`NewlyCompleted`), for 20 seconds.

**Charts:** one axis, thin bars with the number beside them, the unit said once, and the same figures as a table below. The colours are `unit-1` to `unit-4`,
checked for colour blindness and contrast in both themes. A chart is a link to nothing and its drawing an image with a name; the table is what a screen reader reads.
It shows the result that the lines are ranked by, and says so below. What was rounded already is marked and has two digits after the point, as in the sentence beside it; an exact result is never shortened. If somebody chooses another one (`ResultChoice`), it says by what they are still ranked.

**Two more forms.** A waterfall (`Waterfall`) leads from one total to the other: neutral bars for the totals, violet up and pink down, each beginning where the last one ended, on a scale that begins at zero. Where the changes would be too small to see beside the totals, the sentence stands alone and the list compares them. A grid
(`HeatMap`) has two divisions and one colour from a little to enough, with the exact number in every place, and a dash where there are no records. What is most worth a look stands in a frame of the first colour, with a sign and words, once on a page.

## Public pages

The landing page (`/`, `app/landing-page.tsx`, `features/landing`) is a film, not a screen of the workspace. It has its own palette, type sizes and
buttons: what all chapters share is in `landing.css`, and each chapter has a file of its own. It leads to `/data`. The older address `/bakery` leads to `/`.
`app/welcome-page.tsx`, about one person's own data, has no address and is kept for its examples (`DataExamples`).

**The idea is light.** Everyone stands on the same ground, each with a shadow of their own. Violet light comes from one side and pink from the
other, and what you see depends on where you stand.

- **Orange means one thing: you.** Your shadow, your turn, your choice. On this page it never warns and never decorates.
- **Photographs carry the chapters.** They show people and places in light, graded in the colours of the page. The grain lies over them (`.grain`),
  so the files stay small. Use only pictures that are free for commercial use, name the photographer at the end of the page, and never present anyone
  as a customer. No brands, signs or names may be readable in it. In Arabic the pictures of the roles are mirrored, except one with writing
  (`hasWriting`). A picture has no text of its own (`alt=""`): what matters is said beside it. `Photo` offers two sizes and loads late; only the first
  picture loads at once.
- **The reader's figure stays free.** No words of the opening may lie on the person in orange. In a wide window the words end before them
  (`--figure-x`), and in an upright one the picture begins below the words, however long they are. If that picture changes, change these measures in
  `opening.css` and `opening-scene.ts`, and the test for them.
- **Paper and night take turns.** Between them the light goes as it does behind a blind (`.blind`), and the pictures of the roles change the same way.
  This is the only transition. No glowing shapes, no gradient text, no row of equal cards.
- **Type:** the family of the workspace on its width axis, with `t-giant`, `t-title`, `t-statement` and `t-lead`. Sizes are set per script, each about
  half as large again as the next, so a heading leads its text and never drowns it. One large statement for each chapter. Names and figures stand in
  a `<bdi>`: in Arabic, a Latin name then keeps to the same edge of its column as the Arabic ones. A line break never parts a number from its unit
  (`30\u00a0minutes`). Where a large statement would end with two words left over, balance its lines (`text-wrap: balance`).
- **A chapter is as long as what it shows.** Between chapters there is one space, `--chapter`. Nothing is held still while the page scrolls past it, and
  a chapter that a person can change keeps its height, so that nothing below it moves.
- **What a reader doesn't need steps back. It is never crossed out.** The message in "New chat" is one message, grey up to the question.
- **The wordmark is large once**, at the very end. In the header the official mark and lettering (`brand.tsx`) keep a restrained size.
- **The header takes the light of the chapter under it.** Each chapter says which: `data-chapter` with `data-tone="night"`, `"paper"` or `"rose"`.
  It has a ground of its own as soon as the first words of the opening come under it, and on a phone the way into the workspace joins it when the one
  in the opening goes under it. The menu has the five chapters, the workspace, the language and the light. It is a `<dialog>` beside the header, because
  its own closing must not wait for the header.
- **A choice between a few is a set of `.choices`:** a ring at what can be taken, the orange point at what has been taken. All of them are in sight at
  once, whole and at least 44 px high. No row that has to be pushed sideways, and no list whose end is cut off.
- **Show the product, not a picture of it:** examples use the real renderer, the wording of the product and results of its own rules, and carry an
  "Example" badge. They are a size larger than in the workspace and have only as many records as a phone can show at that size. Where two views don't fit
  beside each other, they take turns. The answers in `role-data.ts` are compared with those of the real engine by `role-data.test.ts`.
- **Motion** follows the scrolling or answers a person. What starts by itself ends by itself within five seconds: the light that passes over the line
  of people, and the request that is said once and then waits for a decision. Never take over scrolling, and never hide anything until an animation
  has run. With reduced motion, or in a browser without `animation-timeline`, everything is simply there.
- **When the example changes,** what was there leaves before the next thing arrives, and what is alike in both stays where it is (`data-stays`). The header
  stays above it. While it moves, the browser holds a picture in front of the page, so a press ends the movement and is passed on: nobody has to wait.
- **The ring of the focus** is `--ring`: violet on paper, white on a photograph.
- **Profiles** in the footer are the official ones (`PROFILES` in `closing.tsx`). Never link to one that doesn't exist.
- **Cost:** animate transforms, opacity, masks or a `clip-path`; never a filter or a shadow on something that moves.
- **Loading:** the opening comes first. The chapters and the footer are a file of their own (`landing-chapters.tsx`), which is asked for when the
  first picture is there, so keep what only they need out of the opening. Links slide only once the page is whole: until then they lead there at
  once. Whoever comes back from the workspace stands where they left (`landing-page.tsx`). `vite-preload.ts` writes the page's first files into the
  start script of `index.html`, in the language that will be shown. On a phone the picture waits for the main script, because a slow connection
  cannot carry both and the words matter more. It is an AVIF there, a quarter lighter than a WebP that looks the same. Its blurred colours,
  `queue-tiny.webp`, are part of the stylesheet and stand in for it. The lights load after it. When that picture changes, make both of its small
  versions again and change `first-picture.ts`, which the page and the script share.
- **Targets**, on the production build: Lighthouse performance 95 and accessibility 100, LCP 2.5 s, CLS 0.1, INP 200 ms.
- Nothing is claimed that does not exist: no customers, figures, integrations or purchases.

**Sign-in** has the picture of the opening beside its column. The shadows on the ground hold a few made-up records, one for each person, and the shadow of the
account that is being considered comes into the light. The scene is hidden from screen readers, and the words below it say what it shows.

## The agent

| State        | Presentation                                                                              |
| ------------ | ----------------------------------------------------------------------------------------- |
| Empty        | A question, the promise that nothing changes until kept, and examples                     |
| Request      | The person's words at the inline end, with the orange point                               |
| Recording    | Replaces the composer: live level, time, discard, done                                    |
| Processing   | `WorkingLight` and what is happening in words; the request can be stopped and returns     |
| Question     | Answers that take one press, or typing                                                    |
| Proposal     | The finding in words, coverage in units, whether it can be kept. Decided in the workspace |
| Not possible | Why, and examples that work                                                               |
| Unreachable  | The request is kept, with a retry                                                         |
| Decided      | The proposal stays in the conversation with its outcome                                   |

While requests are not interpreted by a model, a label says so and stays in sight.

**Reading aloud** (`features/speech`). `ListenButton` stands beside the answer that it reads, and becomes "Stop" while it speaks. `Spoken` shows the words that
are read and whose voice it is: one of the device, or that of a provider. If something may not be read, it says so and the text stays. Only one thing speaks at
a time. Nothing sounds that nobody has asked for: reading new answers aloud is a switch, and it is off until a person turns it on.

## The transformation

The signature interaction (`features/workspace/proposal-review.tsx`). Protect it.

1. The same records in up to three stages: **your view now**, **as you asked**, **safer version**. Choosing one moves the records to their new places.
2. Each stage states its coverage in units and in words (`Coverage`): "12 of 14 visible — 2 hidden". Hidden work stays on screen as a dashed card in its own
   place.
3. A verdict names the people affected, not the rule that was broken.
4. When a view is blocked there is no keep button. The main action shows the safer version, which is then approved separately. Cancel is always beside it.
5. When the records or the view change during a review, the verdict says so and the main action previews again.

An **operation** changes shared records, so it never looks like a view choice: it stays on the record it concerns, is absent from previews, and asks once more
in place when it cannot be undone.

## The six compositions

One person's page about their data (`features/focus/views`). Each has one thing that the eye reaches first, and no two lead with the same kind of thing.

- **Leads:** a sentence (Briefing), an arc with its gap (Goal), before, after and the difference (Compare), one mark for each record (Exceptions), a wide line (Timeline), the table itself (Records). The one main number has `MAIN_FIGURE`, so it moves to its new place when the view changes.
- **A scale stands still** from the first step on (`TryAmount`). What is shown beside it changes with every amount, and a scale that changed along would carry the amount away from under the hand.
- **A try looks like a try.** Whatever is not kept has the badge "Preview". A page that is only tried has the violet ring and the night bar. The slider is orange because it is the person's choice.
- **Missing is not zero.** A period or a record without a value has a dashed edge and words, and is counted on its own.
- **Less and more** have a side each, and a colour for good or bad only where the person has a target or a limit.
- **"Why this?"** stands at the end of every view, closed, with the rule, the file, the period, what was left out and the calculation.
- **On phones** the finding and one action come first. The control for a try opens in a sheet, the distribution on demand, and records are cards with the table as a choice.
- Every line that leads to records is a button as wide as the page, with its name, its amount and an arrow.

## Motion

Only to show what changed: records moving (460 ms, `withViewTransition`) or easing in and out where only one view has them, a message or a form arriving
(`animate-arrive`, 220 ms), the point of a button opening, and `WorkingLight` while work is in progress. No entrance animation on load and no hover movement.
Every animation stops for `prefers-reduced-motion`.

## Accessibility

WCAG 2.2 AA in both themes. Everything works by keyboard. When a control disappears after use, move focus on
purpose: to the proposal when a preview starts, to the page title when it ends. Touch targets are 44 px below
1024 px. Status changes use `role="status"`, `log` or `alert`, once each.

## Do not

- Add gradients, glows, glass or photographs outside [public pages](#public-pages), sign-in, `night` and the `lit-*` utilities, or illustrations and emoji as decoration.
- Use orange for a warning, or ink for anything but the main action.
- Move the logo, or use it as a picture or a pattern.
- Show a number, badge, chart or avatar that no data supports.
- Put every group of content in a card, or a card inside a card.
- Use all-caps labels, dot-separated meta text, or arrows on buttons that do not move anywhere.
- Add a second accent, font, icon set, component library or local copy of a token.
- Present a sample or a planned feature as working.

## Acceptance

A screen is finished when all of these hold.

- [ ] Reviewed at 1440, 1280 and 390 px, and at 2560 px if the layout is new, in light and dark, in English and Arabic.
- [ ] No sideways scrolling at 320 px, and the main action is reachable without hunting.
- [ ] The first thing the eye reaches is the thing that matters most.
- [ ] Loading, empty, failed and long-content states are designed.
- [ ] `npm run check` passes, and its accessibility test is in `tests/e2e`.
