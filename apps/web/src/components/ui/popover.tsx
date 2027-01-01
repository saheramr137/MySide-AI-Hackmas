import { cn } from "cn";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface PopoverProps {
  /** The button that opens it. Spread what it gets onto a `<button>`. */
  trigger: (props: {
    "aria-expanded": boolean;
    "aria-controls": string;
    onClick: () => void;
  }) => ReactNode;
  /** Names what is in it. */
  label: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}

/**
 * A small panel below its button, for a few choices that need no page. It is part of the page, so what is in it is read
 * right after its button. Escape, a press elsewhere, and leaving it with the keyboard close it.
 */
export function Popover({ trigger, label, className, children }: PopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const leave = ({ target }: Event) => {
      if (target instanceof Node && !root.current?.contains(target)) setIsOpen(false);
    };
    document.addEventListener("pointerdown", leave);
    document.addEventListener("focusin", leave);
    return () => {
      document.removeEventListener("pointerdown", leave);
      document.removeEventListener("focusin", leave);
    };
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    document.querySelector<HTMLElement>(`[aria-controls="${id}"]`)?.focus();
  };

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !isOpen) return;
        event.stopPropagation();
        close();
      }}
    >
      {trigger({
        "aria-expanded": isOpen,
        "aria-controls": id,
        onClick: () => setIsOpen((value) => !value),
      })}
      <div
        id={id}
        role="region"
        aria-label={label}
        hidden={!isOpen}
        className={cn(
          "absolute end-0 top-full z-30 mt-2 w-[min(21rem,100vw-2rem)] animate-appear rounded-lg bg-popover p-1.5 text-popover-foreground shadow-popover motion-reduce:animate-none",
          className,
        )}
      >
        {isOpen && children(close)}
      </div>
    </div>
  );
}
