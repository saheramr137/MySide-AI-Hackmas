import { CornerDownLeft } from "lucide-react";
import { useId } from "react";

interface SuggestionsProps {
  label: string;
  items: string[];
  disabled: boolean;
  onChoose: (item: string) => void;
}

/** Requests that can be sent with one press. */
export function Suggestions({ label, items, disabled, onChoose }: SuggestionsProps) {
  const id = useId();
  if (items.length === 0) return null;
  return (
    <div>
      <p id={id} className="mb-2 text-sm text-muted-foreground">
        {label}
      </p>
      <ul aria-labelledby={id} className="flex flex-col gap-1.5">
        {items.map((item) => (
          <li key={item}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChoose(item)}
              className="group focus-ring flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border bg-card/80 px-3.5 py-2 text-start transition-colors hover:border-input hover:bg-accent disabled:pointer-events-none disabled:opacity-55"
            >
              <span className="flex-1">
                <bdi>{item}</bdi>
              </span>
              <CornerDownLeft
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary rtl:-scale-x-100"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
