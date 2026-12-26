import { cn } from "cn";

/** The brand mark: one record, seen from two sides. The sides turn while the agent is working. */
export function Mark({ className, working = false }: { className?: string; working?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn("size-6 shrink-0", working && "motion-safe:animate-sides", className)}
    >
      <path d="M11 2a10 10 0 0 0 0 20Z" className="fill-current" />
      <path d="M13 2a10 10 0 0 1 0 20Z" className="fill-primary" />
    </svg>
  );
}
