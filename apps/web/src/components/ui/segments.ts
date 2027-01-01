/**
 * One of a few, all of them in sight. A ring marks what can be taken, and the orange point what this person has taken.
 * For buttons with `aria-pressed`, and for labels around a radio button that is only hidden from sight.
 */
export const segments =
  "flex w-fit max-w-full flex-wrap gap-0.5 rounded-2xl bg-muted p-0.5 text-foreground";

export const segment =
  "focus-ring relative inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors before:size-2 before:shrink-0 before:rounded-full before:border-[1.5px] before:border-current before:opacity-60 hover:text-foreground disabled:pointer-events-none has-checked:bg-card has-checked:text-foreground has-checked:shadow-raised has-checked:before:border-you has-checked:before:bg-you has-checked:before:opacity-100 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-raised aria-pressed:before:border-you aria-pressed:before:bg-you aria-pressed:before:opacity-100 max-lg:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0";
