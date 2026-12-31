/** The one look of what a person fills in. */
export const field =
  "focus-ring h-9 min-w-0 rounded-md border border-input bg-card px-3 text-card-foreground transition-colors hover:border-foreground/50 aria-invalid:border-destructive disabled:opacity-60 max-lg:h-11";

/** The browser's own list to choose from, which works everywhere, with an arrow of ours. */
export const select = `${field} select-arrow w-full cursor-pointer`;

export const textField = `${field} w-full`;
