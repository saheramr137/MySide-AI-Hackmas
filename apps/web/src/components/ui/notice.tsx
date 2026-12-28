import type { ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";

const noticeVariants = cva(
  "flex gap-3 rounded-lg p-4 text-sm [&>svg]:mt-0.5 [&>svg]:size-4.5 [&>svg]:shrink-0",
  {
    variants: {
      tone: {
        neutral: "bg-subtle",
        urgent: "bg-urgent-surface [&>svg]:text-urgent",
        safe: "bg-safe-surface [&>svg]:text-safe",
        error: "border border-destructive/40 [&>svg]:text-destructive",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

interface NoticeProps extends VariantProps<typeof noticeVariants> {
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
}

/** The one pattern for feedback: what happened in the title, what it means or what to do below. */
export function Notice({ tone, icon: Icon, title, children }: NoticeProps) {
  return (
    <div className={noticeVariants({ tone })}>
      <Icon aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}
