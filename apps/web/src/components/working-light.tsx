import { cn } from "cn";

/** Something is being worked out: the two lights of the brand go along a line. Say beside it in words what is happening. */
export function WorkingLight({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative block h-0.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted",
        className,
      )}
    >
      <span className="absolute inset-y-0 start-0 w-2/5 rounded-full bg-linear-to-r from-light-violet to-light-pink motion-safe:animate-working motion-reduce:w-full" />
    </span>
  );
}
