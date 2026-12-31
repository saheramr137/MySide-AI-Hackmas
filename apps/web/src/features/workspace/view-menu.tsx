import type { WorkspaceId } from "@myside/contracts";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { useI18n } from "@/i18n/i18n";

interface ViewMenuProps {
  workspace: WorkspaceId;
  isBusy: boolean;
  onAsk: (request: string) => void;
}

/** Views that need no words of one's own. Each of them is a request like any other, so it is previewed and never applied here. */
export function ViewMenu({ workspace, isBusy, onAsk }: ViewMenuProps) {
  const { t } = useI18n();
  const words = t.readyViews;
  return (
    <Popover
      label={words.title}
      trigger={(props) => (
        <Button variant="outline" disabled={isBusy} {...props}>
          <SlidersHorizontal aria-hidden />
          {words.open}
        </Button>
      )}
    >
      {(close) => (
        <>
          <p className="px-3 pt-2 pb-1.5 text-sm text-pretty text-muted-foreground">{words.help}</p>
          <ul>
            {words[workspace].map(({ name, request }) => (
              <li key={request}>
                <button
                  type="button"
                  className="group focus-ring flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-1.5 text-start text-sm font-medium transition-colors -outline-offset-2! hover:bg-accent max-lg:min-h-11"
                  onClick={() => {
                    close();
                    onAsk(request);
                  }}
                >
                  <span className="flex-1">{name}</span>
                  <ArrowRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary rtl:-scale-x-100"
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Popover>
  );
}
