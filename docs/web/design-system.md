# Design system

The standard for every screen, including ones that do not exist yet. Tokens live in
`apps/web/src/styles/index.css`, which is the source of truth for values.

**Character:** a calm, precise tool with one memorable idea, in graphite, lavender and electric indigo. Linear, Raycast and Attio set the quality
bar; do not copy their interfaces.

**The idea: one mark per unit.** Every real unit of work is one dot. The same dots count what is baked,
fill a tray, stand on the pickup line, and show what a view would hide. The brand mark is one dot seen from
two sides. Quantities come from data, always; a dot that stands for nothing is a defect.
An order keeps its color while others finish.

## Tokens

Use a token utility such as `bg-card`. Raw colors, Tailwind's palette and physical directions (`ml-`,
`text-left`) fail lint, and utilities outside the scales below do not exist.

| Token                       | Use                                                                           |
| --------------------------- | ----------------------------------------------------------------------------- |
| `background`                | The canvas: rail and agent                                                    |
| `card`                      | The workspace page, cards, inputs                                             |
| `subtle`, `muted`, `accent` | Table heads and neutral notices; wells and own messages; hover, current       |
| `muted-foreground`          | Secondary text                                                                |
| `border`, `input`           | Separation; the edge of something to interact with (3:1)                      |
| `primary`                   | The main action, selection, focus and the frame of a proposal. Nothing else   |
| `proposed`                  | Head of a proposal: not approved yet                                          |
| `urgent`, `urgent-surface`  | Due soon, hidden, or blocked                                                  |
| `safe`, `safe-surface`      | Tested, and nothing urgent hidden                                             |
| `destructive`               | Something failed. Not for risks                                               |
| `unit-1` to `unit-4`        | Whose unit it is, only through `seriesColor`; text on it is `unit-foreground` |

- **Themes:** dark is near-black graphite with a lavender accent; light is cool paper with electric indigo. Define every token in both. Never write `dark:` in
  a feature; if it seems necessary, a token is missing.
- **Meaning is never color alone.** Add an icon and words.
- **Type:** Instrument Sans for Latin and Readex Pro for Arabic, chosen per character by the font stack.
  `text-2xl` page title, `text-xl` the main statement, `text-lg` card title, `text-base` body, `text-sm`
  secondary, `text-xs` badges and rail labels. Weights: 400, 500, 600. Sentence case. Use `tabular-nums` for
  numbers.
- **Large type is set per script** in the tokens: Arabic gets a smaller size, more line height and no letter spacing.
  So a heading needs only its `text-*` utility; never add `tracking-*` or `leading-*` to it.
- **Very large screens:** the root size grows a little from 2560 px and again from 3200 px, and the application stops
  widening at 120 rem. Content is never stretched to fill a screen.
- **Shape:** `rounded-xl` page and frames, `lg` cards and inputs, `md` controls, `sm` badges, full for units.
- **Elevation:** borders separate. `shadow-raised` is only for the workspace page, the composer and sheets; in dark
  its lit upper edge makes them glass. The current rail item has it too. `shadow-action` belongs to the main button,
  `shadow-proposed` to a proposal, and `shadow-unit` to a unit that can be handled: on a tray or the pickup line.
- **Light:** in the application it is still. `lit-canvas` is on the page behind everything, and `lit-panel` on the workspace
  page and its brief. Nothing else is lit, and it never moves.
- **Space:** 8 within a group, 16 within a card, 32 between sections (`gap-2`, `p-4`, `mt-8`).

## Components

Reuse these before writing anything new. shadcn/ui is the only component source; restyle what it generates
to these tokens and delete variants nobody uses.

| Component        | Rule                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`         | One `default` per decision; `outline` beside it; `ghost` in toolbars; `link` in text. Sizes include the touch target, so never set a height |
| `Badge`          | A fact about its neighbour: `neutral`, `urgent` or `safe`                                                                                   |
| `Notice`         | All inline feedback: what happened, then what it means or what to do                                                                        |
| `Units`, `Slots` | Quantities and containers. Always with the number in text                                                                                   |
| `Sheet`          | Secondary surfaces on small screens                                                                                                         |
| `Mark`           | The brand; `working` while the agent works                                                                                                  |
| `focus-ring`     | The one focus style, on everything interactive                                                                                              |

## Layout

- **From 1024 px:** rail, workspace page, agent. Each scrolls alone, and the window never does. What is in a
  panel sits in a `relative` box, so that hidden texts (`sr-only`, which are absolute) scroll with it.
- **Below:** top bar, one page, and the agent behind a bar at the bottom.
- The workspace is a container (`@container`). Its content responds to its own width (`@2xl:`), not the
  screen's.
- **Page order:** title, a sentence naming the current view, the brief, the records. The brief is one
  true statement about what matters now, with a picture only if it adds something. Never a row of statistics.
- Leave space empty rather than fill it. If a page looks bare, give its real content more presence.
- Settings are one centered panel of at most 42 rem on the same page surface, with a ruled row for each setting.
- **Long names and enlarged text** are normal content. Let text wrap, let a group of buttons wrap before one shrinks below
  its words, and never fix the height of something that holds text.
- **Before the workspace** (`EntryFrame`): one column of at most 28 rem. From 1024 px, sign-in puts the landing page's
  sculpture beside it. The scene has no ambient motion there; it moves to the view of the account being considered.

**Right to left:** logical classes only; `rtl:-scale-x-100` on icons that point; `<bdi>` around data;
`dir="auto"` on free text. Numbers and times come from `useI18n`. Arabic counts use `units`, which handles
the dual and plural forms.

**Forms:** label above, always present (visually hidden only for the composer). Hint below. An error replaces
the hint, uses `text-destructive` with an icon, says how to fix it, and is linked with `aria-describedby`.
Never clear what a person typed.

**Settings:** a choice (`Choices`) applies at once; a value a person must confirm has its own Save button and says
what was saved, in place of the hint.

**Feedback:** loading keeps the final layout. Empty says what will appear. Failure offers the next step.
A page that fails as a whole becomes `ErrorPage`: what happened, two ways on, and no technical details.
Confirm by showing the changed thing, not with a toast.
A change to shared records is also named for everyone who has them open (`NewlyBaked`), for 20 seconds.

## Public pages

The first page (`/`, `app/welcome-page.tsx`) is about a person's own data. The story of the bakery (`/bakery`, `app/bakery-page.tsx`) is one example.
Both use `features/landing`, and the same tokens and components, and are louder.

- **Only here:** `text-display` and `text-display-sm`, the `large` button, light, and depth. Light shows where to
  look: the shared records and the view in use. It is never a background texture.
- **The opening and the last screen are a stage:** they carry `.dark` in both themes. Everything between follows the theme.
- **Sign-in** shares the stage, the sculpture and the threads, which are still there. Nothing else from this list.
- **The sculpture** is CSS 3D with no library. It has one solid plate of shared records and glass views above it, and
  its pieces travel; they are never copied. Captions keep clear of the floating pieces, which a unit test checks. Its controls are real text, and the scene is hidden from screen readers.
- **The threads** (`living-threads.tsx`) are the living background: one thread of light per shared record, with the
  record travelling along it. They run into the shared source, keep to the sculpture's side and turn back above the controls.
  A phone has no free side, so there they are only a faint glow without travelling records.
- **The central story** (`one-source.tsx`) ties each record in an interface to its place in the source. The words
  scroll normally and the picture follows them; never take over scrolling.
- **Motion** may be slow and ambient, with a visible pause. It is off with reduced motion, and scroll effects move
  content without hiding it.
- **Show the product, not a picture of it:** examples use the real renderer with the contract fixtures and carry an
  "Example" badge.
- **Cost:** animate transforms, opacity or a canvas; never a filter or shadow on something that moves. Ambient canvas
  motion uses `useAmbientFrames`, which stops off screen and slows down on slow devices. Load it lazily.
- **Targets**, on the production build: Lighthouse performance 95 and accessibility 100, LCP 2.5 s, CLS 0.1, INP 200 ms.
- Nothing is claimed that does not exist: no customers, figures, integrations or purchases.

## The agent

| State        | Presentation                                                                              |
| ------------ | ----------------------------------------------------------------------------------------- |
| Empty        | A question, the promise that nothing changes until kept, and examples                     |
| Request      | The person's words, at the inline end                                                     |
| Recording    | Replaces the composer: live level, time, discard, done                                    |
| Processing   | The mark turns; the request can be stopped and returns to the box                         |
| Question     | Answers that take one press, or typing                                                    |
| Proposal     | The finding in words, coverage in units, whether it can be kept. Decided in the workspace |
| Not possible | Why, and examples that work                                                               |
| Unreachable  | The request is kept, with a retry                                                         |
| Decided      | The proposal stays in the conversation with its outcome                                   |

While requests are not interpreted by a model, `AgentPort.limits` keeps a label in sight in the conversation.

## The transformation

The signature interaction (`features/workspace/proposal-review.tsx`). Protect it.

1. The same records in up to three stages: **your view now**, **as you asked**, **safer version**. Choosing one
   moves the records to their new places.
2. Each stage states its coverage in units and in words (`Coverage`): "12 of 14 visible — 2 hidden". Hidden
   work stays on screen as a dashed card in its own place.
3. A verdict names the people affected, not the rule that was broken.
4. When a view is blocked there is no keep button. The main action shows the safer version, which is then
   approved separately. Cancel is always beside it.

5. When the records or the view change during a review, the verdict says so and the main action previews
   again.

An **operation** changes shared records, so it never looks like a view choice: it stays on the record it
concerns, is absent from previews, and asks once more in place when it cannot be undone.

## Motion

Only to show what changed: records moving (460 ms, `withViewTransition`) or easing in and out where only
one view has them, one pass of light over a new proposal (900 ms), a message arriving (220 ms), the
mark turning while work is in progress. No entrance animation on load and no hover movement. Every animation
stops for `prefers-reduced-motion`.

## Accessibility

WCAG 2.2 AA in both themes. Everything works by keyboard. When a control disappears after use, move focus on
purpose: to the proposal when a preview starts, to the page title when it ends. Touch targets are 44 px below
1024 px. Status changes use `role="status"`, `log` or `alert`, once each.

## Do not

- Add gradients, glows, glass (outside [public pages](#public-pages) and the two `lit-*` utilities), stock illustrations or emoji as decoration.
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
