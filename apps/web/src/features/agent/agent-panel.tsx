import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";

export interface SuggestedChange {
  /** The view it leads to, in plain words. */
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
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground">{t.agent.intro}</p>
      {suggestion && (
        <div className="flex flex-col gap-3 border-t pt-5">
          <p className="font-medium">{t.agent.show(suggestion.description)}</p>
          <Button
            variant="outline"
            className="h-11 w-full"
            disabled={isPreviewing}
            onClick={suggestion.apply}
          >
            {isPreviewing ? t.agent.previewing : t.agent.preview}
          </Button>
        </div>
      )}
    </div>
  );
}
