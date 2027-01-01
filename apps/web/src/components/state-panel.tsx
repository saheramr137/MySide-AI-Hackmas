import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const TONES = {
  neutral: "bg-card text-primary",
  safe: "bg-safe-surface text-safe",
  urgent: "bg-urgent-surface text-urgent",
};

interface StatePanelProps {
  icon: LucideIcon;
  tone?: keyof typeof TONES;
  title: ReactNode;
  /** What it means, or what to do about it. */
  children?: ReactNode;
  /** The way on. */
  actions?: ReactNode;
}

/** For a page that has nothing to show: one sign, what is so, and the way on. */
export function StatePanel(props: StatePanelProps) {
  const { icon: Icon, tone = "neutral", title, children, actions } = props;
  return (
    <div className="flex flex-col items-center rounded-2xl bg-subtle px-5 py-12 text-center sm:py-16">
      <span
        className={cn(
          "mb-4 grid size-14 place-items-center rounded-full shadow-raised",
          TONES[tone],
        )}
      >
        <Icon aria-hidden className="size-6" />
      </span>
      <p className="heading-lead text-balance wrap-anywhere">{title}</p>
      {children && (
        <div className="mt-1 max-w-[34rem] text-pretty wrap-anywhere text-muted-foreground">
          {children}
        </div>
      )}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}
