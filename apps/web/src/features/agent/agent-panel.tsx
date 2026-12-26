import { Button } from "@/components/ui/button";
import {
  describeView,
  originalView,
  urgentCardsView,
  type LocalView,
} from "@/features/workspace/local-view";

interface AgentPanelProps {
  kept: LocalView;
  isPreviewing: boolean;
  onPreview: (view: LocalView) => void;
}

/** Placeholder content: MS-D01-03 replaces the fixed suggestion with real requests and proposals. */
export function AgentPanel({ kept, isPreviewing, onPreview }: AgentPanelProps) {
  const suggestion = kept.layout === "table" ? urgentCardsView : originalView;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground">
        You will be able to ask for changes by voice or text here. That is not connected yet, so try
        a ready-made change. If you keep it, it lasts until you reload the page.
      </p>
      <div className="flex flex-col gap-3 border-t pt-5">
        <p className="font-medium">Show {describeView(suggestion)}</p>
        <Button
          variant="outline"
          className="h-11 w-full"
          disabled={isPreviewing}
          onClick={() => onPreview(suggestion)}
        >
          {isPreviewing ? "Previewing now" : "Preview this change"}
        </Button>
      </div>
    </div>
  );
}
