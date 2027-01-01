import type { FocusResponse } from "@myside/contracts";
import { Brain, ChevronDown, CornerDownLeft } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { Guided } from "./guided";
import type { Trial } from "./proposal";
import { keepWish, readWish } from "./wish";

interface InviteProps {
  datasetId: string;
  focus: FocusResponse;
  onSay: (text: string) => void;
  onTry: (trial: Trial) => void;
}

/** For somebody who has not said yet what matters to them: in their own words, or chosen from lists. The examples are made from the columns. */
export function Invite({ datasetId, focus, onSay, onTry }: InviteProps) {
  const { t } = useI18n();
  const words = t.focus.invite;
  const id = useId();
  /** What they have chosen before the file was here. */
  const [wish] = useState(readWish);
  const [isGuided, setGuided] = useState(wish !== null);
  useEffect(() => keepWish(null), []);
  const { starters } = focus;
  if (starters.length === 0 && focus.options.measures.length === 0) return null;
  return (
    <section
      aria-labelledby={id}
      className="@container flex flex-col gap-4 rounded-xl border bg-card p-5 @2xl:p-6"
    >
      <div className="flex items-start gap-3.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-primary">
          <Brain aria-hidden className="size-4.5" />
        </span>
        <div>
          <h2 id={id} className="heading-section">
            {words.title}
          </h2>
          <p className="max-w-prose text-pretty text-muted-foreground">{words.help}</p>
        </div>
      </div>
      {starters.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{words.try}</p>
          <ul className="flex flex-col gap-1.5">
            {starters.map((text) => (
              <li key={text}>
                <button
                  type="button"
                  lang="en"
                  onClick={() => onSay(text)}
                  className="group focus-ring flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2 text-start transition-colors hover:border-input hover:bg-subtle"
                >
                  <span className="flex-1">
                    <bdi>{text}</bdi>
                  </span>
                  <CornerDownLeft
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary rtl:-scale-x-100"
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button
            variant="link"
            size="inline"
            aria-expanded={isGuided}
            aria-controls={`${id}-guided`}
            onClick={() => setGuided(!isGuided)}
          >
            {words.guided}
            <ChevronDown
              aria-hidden
              className={isGuided ? "rotate-180 transition-transform" : "transition-transform"}
            />
          </Button>
          <p className="text-sm text-muted-foreground">{words.guidedHelp}</p>
        </div>
        <div id={`${id}-guided`} hidden={!isGuided}>
          {isGuided && <Guided datasetId={datasetId} focus={focus} onTry={onTry} first={wish} />}
        </div>
      </div>
    </section>
  );
}
