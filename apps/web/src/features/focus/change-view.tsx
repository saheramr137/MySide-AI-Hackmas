import type { FocusResponse, FocusView } from "@myside/contracts";
import { cn } from "cn";
import {
  BookmarkCheck,
  ChartLine,
  Check,
  CircleAlert,
  Flag,
  LayoutDashboard,
  LayoutTemplate,
  Newspaper,
  Rows3,
  Scale,
  Sparkles,
  Target,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { useI18n } from "@/i18n/i18n";
import { useKeepLayout } from "./queries";
import type { Shown } from "./use-place";

export const VIEW_ICONS: Record<Shown, LucideIcon> = {
  briefing: Newspaper,
  goal: Target,
  compare: Scale,
  exceptions: Flag,
  timeline: ChartLine,
  records: Rows3,
  standard: LayoutDashboard,
};

interface ChangeViewProps {
  datasetId: string;
  layout: FocusResponse["layout"];
  shown: Shown;
  /** While something is only tried, nothing about the page can be kept. */
  isTrial: boolean;
  onOpen: (view: Shown) => void;
  /** Leads to where the page begins on its own. */
  onRestored: () => void;
}

/** The other ways to see this page. Only those that this data can fill, each with what it would show. */
export function ChangeView(props: ChangeViewProps) {
  const { datasetId, layout, shown, isTrial, onOpen, onRestored } = props;
  const { t, locale } = useI18n();
  const words = t.focus.views;
  const keep = useKeepLayout(datasetId);
  const possible = layout.options.filter(({ isPossible }) => isPossible);
  const others = layout.options.filter(({ isPossible }) => !isPossible);
  const suggested = layout.suggested?.view === shown ? null : layout.suggested;
  const { preferred } = layout;
  const option = (view: Shown, reason: string, close: () => void, isSuggested = false) => {
    const Icon = VIEW_ICONS[view];
    const isCurrent = view === shown;
    return (
      <button
        key={view}
        type="button"
        aria-pressed={isCurrent}
        onClick={() => {
          close();
          if (!isCurrent) onOpen(view);
        }}
        className={cn(
          "focus-ring group flex w-full cursor-pointer items-start gap-3 rounded-md px-2.5 py-2.5 text-start -outline-offset-2! transition-colors hover:bg-accent",
          isCurrent && "bg-accent",
        )}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-primary">
          <Icon aria-hidden className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-x-2 font-medium">
            {view === "standard" ? words.standard : words.names[view]}
            {isSuggested && (
              <span className="flex items-center gap-1 text-xs font-medium text-primary">
                <Sparkles aria-hidden className="size-3.5" />
                {words.suggested}
              </span>
            )}
            {view === preferred && (
              <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <BookmarkCheck aria-hidden className="size-3.5" />
                {words.isDefault}
              </span>
            )}
          </span>
          <span className="text-sm text-pretty text-muted-foreground">
            <bdi>{reason}</bdi>
          </span>
        </span>
        {isCurrent && <span aria-hidden className="mt-3 size-2 shrink-0 rounded-full bg-you" />}
      </button>
    );
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <Popover
        label={words.change}
        className="max-h-[min(36rem,70dvh)] w-[min(24rem,100vw-2rem)] overflow-y-auto"
        trigger={(button) => (
          <Button variant="outline" data-control="change-view" {...button}>
            <LayoutTemplate aria-hidden />
            {words.change}
          </Button>
        )}
      >
        {(close) => (
          <div className="flex flex-col gap-1">
            {suggested && option(suggested.view, suggested.reason[locale], close, true)}
            <p className="px-2.5 pt-2 pb-0.5 text-xs font-medium text-muted-foreground">
              {words.others}
            </p>
            {possible
              .filter(({ view }) => view !== suggested?.view)
              .map(({ view, reason }) => option(view, reason[locale], close))}
            {option("standard", words.standardHelp, close)}
            {others.length > 0 && (
              <details className="px-2.5 py-1.5 text-sm text-muted-foreground">
                <summary className="focus-ring min-h-8 cursor-pointer rounded-sm py-1 max-lg:min-h-11 max-lg:py-2.5">
                  {words.notPossible}
                </summary>
                <ul className="mt-1 flex flex-col gap-1.5 pb-1">
                  {others.map(({ view, reason }) => (
                    <li key={view} className="text-pretty">
                      <span className="font-medium">{words.names[view]}.</span>{" "}
                      <bdi>{reason[locale]}</bdi>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!isTrial && (
              <div className="mt-1 flex flex-col gap-1 border-t px-1 pt-2 pb-1">
                {shown !== "standard" && shown !== preferred && (
                  <Button
                    variant="ghost"
                    className="justify-start"
                    disabled={keep.isPending}
                    onClick={() => keep.mutate(shown satisfies FocusView)}
                  >
                    <Check aria-hidden />
                    {words.makeDefault}
                  </Button>
                )}
                {preferred !== null && (
                  <Button
                    variant="ghost"
                    className="justify-start"
                    disabled={keep.isPending}
                    onClick={() => keep.mutate(null, { onSuccess: onRestored })}
                  >
                    <Undo2 aria-hidden className="rtl:-scale-x-100" />
                    {words.restore}
                  </Button>
                )}
                <p className="px-3 pb-1 text-xs text-pretty text-muted-foreground">
                  {words.onlyLook}
                </p>
                {keep.isError && (
                  <p role="alert" className="flex gap-1.5 px-3 text-sm text-destructive">
                    <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {t.focus.known.failed}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </Popover>
      <p role="status" className="sr-only">
        {keep.isSuccess && (keep.variables === null ? words.restored : words.saved)}
      </p>
    </div>
  );
}
