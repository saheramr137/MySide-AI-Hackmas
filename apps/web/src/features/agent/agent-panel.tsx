import { Button } from "@/components/ui/button";

export interface SuggestedChange {
  /** Completes "Show …". */
  description: string;
  apply: () => void;
}

interface AgentPanelProps {
  /** Null while there are no records to change the view of. */
  suggestion: SuggestedChange | null;
  isPreviewing: boolean;
}

/** PLACEHOLDER: MS-D01-03 replaces the fixed suggestion with real requests and proposals. */
export function AgentPanel({ suggestion, isPreviewing }: AgentPanelProps) {
  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground">
        You will be able to ask for changes by voice or text here. That is not connected yet, so try
        a ready-made change. If you keep it, it lasts until you reload the page.
      </p>
      {suggestion && (
        <div className="flex flex-col gap-3 border-t pt-5">
          <p className="font-medium">Show {suggestion.description}</p>
          <Button
            variant="outline"
            className="h-11 w-full"
            disabled={isPreviewing}
            onClick={suggestion.apply}
          >
            {isPreviewing ? "Previewing now" : "Preview this change"}
          </Button>
        </div>
      )}
    </div>
  );
}
