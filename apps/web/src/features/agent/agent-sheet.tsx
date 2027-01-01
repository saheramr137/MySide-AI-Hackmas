import { ArrowUp } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useI18n } from "@/i18n/i18n";
import type { AgentPlace } from "./use-agent-sheet";

interface AgentSheetProps {
  place: AgentPlace;
  /** What the bar at the bottom says, if it does not open the agent for views. */
  open?: string | undefined;
  description?: string | undefined;
  children: ReactNode;
}

/** The agent on small screens. The page removes it when a proposal arrives, which also closes it. */
export function AgentSheet({ place, open, description, children }: AgentSheetProps) {
  const { t } = useI18n();
  return (
    <Sheet open={place.isSheetOpen} onOpenChange={place.setIsWanted}>
      <SheetTrigger className="night dark focus-ring flex h-12 w-full cursor-pointer items-center gap-3 overflow-clip rounded-full border ps-4 pe-1.5 text-start font-medium shadow-popover">
        <BrandMark className="h-5" />
        <span className="flex-1">{open ?? t.agent.open}</span>
        <span
          aria-hidden
          className="grid size-9 place-items-center rounded-full bg-strong text-strong-foreground"
        >
          <ArrowUp className="size-4" />
        </span>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        closeLabel={t.agent.close}
        className="night dark h-[85dvh] gap-0 overflow-clip rounded-t-2xl border-t-0 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <SheetHeader className="flex-row items-center gap-2.5 px-5 pt-5 pb-4">
          <BrandMark className="h-5" />
          <SheetTitle>{t.agent.title}</SheetTitle>
          <SheetDescription className="sr-only">{description ?? t.agent.promise}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}
