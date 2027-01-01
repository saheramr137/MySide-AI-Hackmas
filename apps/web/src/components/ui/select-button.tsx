import { ChevronDown, type LucideIcon } from "lucide-react";
import { useId } from "react";

interface SelectButtonProps {
  icon: LucideIcon;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChoose: (value: string) => void;
}

/** A list to choose from that looks like the other buttons of a page. The list itself is the browser's own. */
export function SelectButton({ icon: Icon, label, value, options, onChoose }: SelectButtonProps) {
  const id = useId();
  return (
    <div className="relative flex h-9 shrink-0 items-center gap-2 rounded-full border bg-card px-4 text-sm font-semibold transition-colors hover:border-input hover:bg-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring max-lg:h-11">
      <Icon aria-hidden className="size-4 shrink-0" />
      <label htmlFor={id}>{label}</label>
      <ChevronDown aria-hidden className="-me-1 size-4 shrink-0 text-muted-foreground" />
      {/* It lies over the button unseen, so that a finger, a mouse and a screen reader all find it there. */}
      <select
        id={id}
        value={value}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        onChange={(event) => onChoose(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
