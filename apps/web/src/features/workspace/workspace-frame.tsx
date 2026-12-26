import type { ReactNode, Ref } from "react";

export function WorkspaceTitle({
  ref,
  children,
}: {
  ref?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <h1
      id="workspace-title"
      ref={ref}
      tabIndex={-1}
      className="w-fit rounded-sm text-3xl font-semibold ltr:tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {children}
    </h1>
  );
}

/** The surface that holds records. The colored outline always means "not approved yet". */
export function WorkspaceFrame({
  proposed = false,
  children,
}: {
  proposed?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-proposed={proposed || undefined}
      className="mt-6 overflow-hidden rounded-xl border bg-card text-card-foreground data-proposed:border-primary data-proposed:ring-1 data-proposed:ring-primary"
    >
      {children}
    </div>
  );
}
