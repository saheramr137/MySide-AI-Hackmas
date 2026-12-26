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
      className="focus-ring w-fit rounded-sm text-2xl font-semibold ltr:tracking-tight"
    >
      {children}
    </h1>
  );
}
