import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AgentPanel, type SuggestedChange } from "./agent-panel";

/** The agent on small screens. Closes when a preview starts, so the result is visible. */
export function AgentSheet({ suggestion }: { suggestion: SuggestedChange | null }) {
  const [open, setOpen] = useState(false);
  const closedForPreview = useRef(false);

  const closingSuggestion = suggestion && {
    ...suggestion,
    apply: () => {
      closedForPreview.current = true;
      setOpen(false);
      suggestion.apply();
    },
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button className="h-11 w-full">Change your view</Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)] lg:hidden"
        onCloseAutoFocus={(event) => {
          // The workspace moves focus to the preview; do not pull it back to the trigger.
          if (closedForPreview.current) event.preventDefault();
          closedForPreview.current = false;
        }}
      >
        <SheetHeader className="px-5 pt-5 pb-2">
          <SheetTitle className="text-lg">Change your view</SheetTitle>
          <SheetDescription className="sr-only">
            Preview a change before you keep it.
          </SheetDescription>
        </SheetHeader>
        <div className="px-5 pb-6">
          <AgentPanel suggestion={closingSuggestion} isPreviewing={false} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
