import { useId } from "react";

interface ChoicesProps<Value extends string> {
  label: string;
  hint?: string;
  options: readonly { value: Value; label: string; lang?: string }[];
  value: Value;
  onChoose: (value: Value) => void;
}

/** One of a few options, applied as soon as it is chosen. */
export function Choices<Value extends string>(props: ChoicesProps<Value>) {
  const { label, hint, options, value, onChoose } = props;
  const id = useId();
  return (
    <fieldset aria-describedby={hint && `${id}-hint`} className="flex flex-col gap-2">
      <legend className="mb-2 font-semibold">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            lang={option.lang}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3.5 transition-colors hover:border-input has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name={id}
              checked={option.value === value}
              onChange={() => onChoose(option.value)}
              className="size-4 shrink-0 accent-primary outline-none"
            />
            {option.label}
          </label>
        ))}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </fieldset>
  );
}
