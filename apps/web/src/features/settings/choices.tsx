import { useId } from "react";
import { segment, segments } from "@/components/ui/segments";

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
    <fieldset
      aria-describedby={hint && `${id}-hint`}
      className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3"
    >
      <legend className="sr-only">{label}</legend>
      <div className="min-w-0 flex-1 basis-60">
        {/* The legend cannot stand beside the choice in every browser, so it is repeated for the eye. */}
        <p aria-hidden className="heading-section">
          {label}
        </p>
        {hint && (
          <p id={`${id}-hint`} className="text-sm text-pretty text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <div className={segments}>
        {options.map((option) => (
          <label key={option.value} lang={option.lang} className={segment}>
            {/* It lies over its label unseen, so that a finger, a mouse and a screen reader all find it there. */}
            <input
              type="radio"
              name={id}
              checked={option.value === value}
              onChange={() => onChoose(option.value)}
              className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
