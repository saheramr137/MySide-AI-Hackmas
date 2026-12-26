import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useI18n } from "@/i18n/i18n";

/** The agent on small screens. The page removes it when a proposal arrives, which also closes it. */
export function AgentSheet({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button className="h-11 w-full">{t.agent.title}</Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        closeLabel={t.agent.close}
        className="max-h-[90dvh] gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <SheetHeader className="px-5 pt-5 pb-3">
          <SheetTitle className="text-lg">{t.agent.title}</SheetTitle>
          <SheetDescription className="sr-only">{t.agent.sheetDescription}</SheetDescription>
        </SheetHeader>
        <div className="px-5 pb-6">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
