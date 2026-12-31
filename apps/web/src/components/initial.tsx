import { cn } from "cn";

/** A person, by the first letter of their name. Orange is the person, here as everywhere. */
export function Initial({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full bg-you text-sm font-semibold text-you-foreground",
        className,
      )}
    >
      {Array.from(name)[0]?.toLocaleUpperCase()}
    </span>
  );
}
