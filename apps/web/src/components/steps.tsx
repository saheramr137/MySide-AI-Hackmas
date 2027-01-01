import { cn } from "cn";
import { Check } from "lucide-react";

interface StepsProps {
  /** Names the whole way. */
  label: string;
  steps: readonly string[];
  /** The step that is now, from 0. */
  now: number;
}

/** Where something stands on its way. The orange point is at the step that waits for the person. */
export function Steps({ label, steps, now }: StepsProps) {
  return (
    <ol aria-label={label} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {steps.map((step, index) => (
        <li
          key={step}
          aria-current={index === now ? "step" : undefined}
          className={cn(
            "flex items-center gap-1.5 font-medium",
            index > now ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {index > 0 && (
            <span
              aria-hidden
              className={cn("me-0.5 h-px w-4 sm:w-7", index > now ? "bg-input/50" : "bg-primary")}
            />
          )}
          {index < now ? (
            <Check aria-hidden className="size-3.5 text-primary" />
          ) : (
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                index === now ? "bg-you" : "border-[1.5px] border-input",
              )}
            />
          )}
          {step}
        </li>
      ))}
    </ol>
  );
}
