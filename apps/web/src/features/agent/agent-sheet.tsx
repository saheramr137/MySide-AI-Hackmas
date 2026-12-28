import type { ReactNode } from "react";
import { Mark } from "@/components/mark";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useI18n } from "@/i18n/i18n";

interface AgentSheetProps {
  /** What the bar at the bottom says, if it does not open the agent for views. */
  open?: string | undefined;
  description?: string | undefined;
  children: ReactNode;
}

/** The agent on small screens. The page removes it when a proposal arrives, which also closes it. */
export function AgentSheet({ open, description, children }: AgentSheetProps) {
  const { t } = useI18n();
  return (
    <Sheet>
      <SheetTrigger className="focus-ring flex h-12 w-full cursor-pointer items-center gap-3 rounded-lg border border-input bg-card px-4 text-start shadow-raised">
        <Mark className="size-5" />
        {open ?? t.agent.open}
      </SheetTrigger>
      <SheetContent
        side="bottom"
        closeLabel={t.agent.close}
        className="h-[85dvh] gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <SheetHeader className="flex-row items-center gap-2.5 px-5 pt-5 pb-4">
          <Mark className="size-5" />
          <SheetTitle>{t.agent.title}</SheetTitle>
          <SheetDescription className="sr-only">{description ?? t.agent.promise}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}
