import { useId } from "react";

interface SwitchProps {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** On or off, at once. The whole row can be pressed, and the orange point says that a person has switched it on. */
export function Switch({ label, hint, checked, disabled = false, onChange }: SwitchProps) {
  const id = useId();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-x-8 max-lg:min-h-11">
      <span className="min-w-0 flex-1">
        <span id={`${id}-label`} className="block font-medium">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="block text-sm text-pretty text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-labelledby={`${id}-label`}
        aria-describedby={hint && `${id}-hint`}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="focus-ring relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full border border-input bg-muted transition-colors before:absolute before:start-1 before:top-1 before:size-4.5 before:rounded-full before:bg-muted-foreground before:transition-transform checked:border-strong checked:bg-strong checked:before:translate-x-5 checked:before:bg-you disabled:opacity-50 rtl:checked:before:-translate-x-5"
      />
    </label>
  );
}
