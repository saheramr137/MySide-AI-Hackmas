import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import { Slot } from "radix-ui";

// Sizes include the 44 px touch target on small screens, so callers never set a height.
const buttonVariants = cva(
  "focus-ring inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Ink: what a person decides. With a `Point` when the decision ends something, such as a preview. */
        default: "bg-strong text-strong-foreground hover:bg-strong/90 active:translate-y-px",
        outline:
          "border bg-card text-card-foreground hover:border-input hover:bg-subtle active:translate-y-px",
        /** What cannot be undone, and only where it is asked for the second time. */
        danger:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:translate-y-px",
        ghost: "font-medium hover:bg-accent hover:text-accent-foreground",
        link: "rounded-sm font-medium text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 has-[.point]:pe-1 max-lg:h-11 max-lg:min-w-11 max-lg:has-[.point]:pe-2",
        icon: "size-9 max-lg:size-11",
        /** Pages before the workspace only. */
        large: "min-h-13 max-w-full px-6 py-2 text-base whitespace-normal has-[.point]:pe-2.5",
        inline: "h-auto max-lg:min-h-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

/** The orange point at the end of a button: it is your turn. It opens into the sign of what the button does. */
export function Point({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="point">
      <Icon />
    </span>
  );
}
