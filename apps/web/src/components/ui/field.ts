/** The one look of what a person fills in. */
export const field =
  "focus-ring h-9 min-w-0 rounded-md border border-input bg-card px-3 text-card-foreground transition-colors hover:border-foreground/50 aria-invalid:border-destructive disabled:opacity-60 max-lg:h-11";

/** The browser's own list to choose from, which works everywhere, with an arrow of ours. */
export const select = `${field} select-arrow w-full cursor-pointer`;

/** The same list where it only sets how something works, beside the button that does it. */
export const quietSelect =
  "focus-ring select-arrow h-9 min-w-0 cursor-pointer truncate rounded-full border border-transparent bg-transparent ps-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60 max-lg:h-11";

export const textField = `${field} w-full`;
