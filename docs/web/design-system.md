# Design direction

The direction, and the system built from it in MS-D01-01.

**Character:** a calm, precise, original workspace that feels like a professional tool. Linear,
Raycast and Attio set the quality bar; do not copy their interfaces. It must not look like a bakery
dashboard or a generic AI template.

## Principles

- **Hierarchy from type and space.** Use size, weight and spacing before borders, boxes or color.
- **Color carries meaning.** Neutral surfaces, one accent, and separate colors for risk and success.
  Never rely on color alone.
- **Semantic tokens only.** Components use tokens such as `bg-background` and
  `text-muted-foreground`, defined for both themes in `apps/web/src/styles/index.css`.
- **Motion explains change.** Animate a workspace as it transforms so records can be followed. Respect
  reduced-motion settings.
- **No filler.** No decorative gradients, meaningless badges or invented statistics.

## Layout

- **Desktop:** the workspace with an adjacent agent panel, so a proposal and its effect are visible together.
- **Mobile:** the workspace at full width, with the agent in an accessible sheet.
- Use logical spacing (`ms-`, `pe-`, `text-start`) from the beginning so Arabic mirrors correctly.

## Signature moments

These deserve the most design effort.

1. **Proposal comparison:** current and proposed views, what becomes hidden, the risk, and the safer
   alternative. Approve and cancel are equally easy to find.
2. **Voice recording:** clear idle, recording, transcribing and failed states, an editable transcript,
   and typing always available.

## Quality bar

- Contrast meets WCAG 2.2 AA in both themes.
- Everything works by keyboard with visible focus, and focus moves sensibly through panels and sheets.
- Every data view has designed loading, empty and error states.

## The system

The source of truth is `apps/web/src/styles/index.css`.

- **Idea:** the same records, seen differently. The workspace states its current view in a plain
  sentence, a proposed view puts a colored frame around the workspace, and each record moves from its
  old place to its new one.
- **Color:** cool green-grey neutrals with one ultramarine accent.

  | Token                      | Use                                                         |
  | -------------------------- | ----------------------------------------------------------- |
  | `background`, `card`       | The page, and the surface that holds records                |
  | `primary`                  | The main action, and the frame around a proposal            |
  | `proposed`                 | Background of the proposal bar; only for unapproved changes |
  | `urgent`, `urgent-surface` | Urgent records, always with an icon and the word            |
  | `destructive`              | Errors                                                      |

- **Type:** Readex Pro for everything. It covers Latin and Arabic in one family and is served by the
  app, so no font service is contacted. Page title 30 px semibold, section title 18 px, body 16 px,
  secondary 14 px. Use sentence case; do not use all-caps labels. Tighten
  letter spacing only with `ltr:`, because it breaks the joins between Arabic letters.
- **Density:** table rows are about 56 px. Primary touch targets on phones are 44 px high.
- **Shape:** 16 px corners on the workspace, 10 px on cards, 8 px on controls. Borders separate
  surfaces, not shadows.
- **Motion:** 320 ms for records, through the browser's View Transitions API (`withViewTransition`).
  Without support, or with reduced motion requested, changes apply at once.
- **Focus:** when a control disappears after use, move focus on purpose: to the proposal when a preview
  starts, and to the page title when it ends.
