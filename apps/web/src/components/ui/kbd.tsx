import type { ReactNode } from "react";

/** The keys that do the same. Only where there is likely to be a keyboard. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd
      dir="ltr"
      className="rounded-sm border px-1.5 py-px font-sans text-xs font-medium whitespace-nowrap text-muted-foreground max-lg:hidden"
    >
      {children}
    </kbd>
  );
}
