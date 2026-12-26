# Design direction

Status: planned. MS-00 added only neutral starter tokens and one shadcn/ui button. MS-D01-01 turns
this direction into a system.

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

## Decide in MS-D01-01

Typefaces (Latin and Arabic), accent color, type scale, density, corner radius and motion timing.
