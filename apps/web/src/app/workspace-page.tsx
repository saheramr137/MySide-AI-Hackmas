import { genericTasks } from "@myside/contracts/fixtures";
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
import { AgentPanel } from "@/features/agent/agent-panel";
import type { LocalView } from "@/features/workspace/local-view";
import { useViewPreview } from "@/features/workspace/use-view-preview";
import { Workspace } from "@/features/workspace/workspace";
import { AppShell } from "./app-shell";

export function WorkspacePage() {
  const { kept, view, isPreviewing, preview, keep, cancel } = useViewPreview();
  const [sheetOpen, setSheetOpen] = useState(false);
  const closedForPreview = useRef(false);

  function previewFromSheet(next: LocalView) {
    closedForPreview.current = true;
    setSheetOpen(false);
    preview(next);
  }

  return (
    <AppShell
      agent={<AgentPanel kept={kept} isPreviewing={isPreviewing} onPreview={preview} />}
      agentSheet={
        isPreviewing ? null : (
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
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
                <AgentPanel kept={kept} isPreviewing={isPreviewing} onPreview={previewFromSheet} />
              </div>
            </SheetContent>
          </Sheet>
        )
      }
    >
      <Workspace
        tasks={genericTasks}
        view={view}
        isPreviewing={isPreviewing}
        onKeep={keep}
        onCancel={cancel}
      />
    </AppShell>
  );
}
