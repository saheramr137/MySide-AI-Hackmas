import type { FileChange, FocusItem, FocusResponse, Phrase } from "@myside/contracts";
import { cn } from "cn";
import {
  ArrowDownRight,
  ArrowUpRight,
  CloudOff,
  FileClock,
  Minus,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { seriesColor } from "@/components/units";
import { WorkingLight } from "@/components/working-light";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { SignedFigure, isZero, useShare } from "../figures";
import type { Place } from "../use-place";

/** What every composition gets. */
export interface ScreenProps {
  datasetId: string;
  /** The title of the data. */
  source: string;
  focus: FocusResponse;
  place: Place;
}
export const itemIn = ({ items }: FocusResponse, id: string | null): FocusItem | undefined =>
  items.find((one) => one.id === id);

/** The number that a page is about. In the next composition it moves to its new place, so that the eye can follow it. */
export const MAIN_FIGURE: CSSProperties = { viewTransitionName: "focus-figure" };

/** Which series a part has. Only so many can be told apart, and the others share one. */
export const seriesOf = (index: number) => (index < 4 ? seriesColor(index) : "bg-input");

/** What is still being calculated, or could not be. What was there before stays where it is. */
export function Arriving({
  query,
}: {
  query: { isError: boolean; isFetching: boolean; refetch: () => unknown };
}) {
  const { t } = useI18n();
  if (query.isError) {
    return (
      <Notice tone="error" icon={CloudOff} title={t.focus.views.failed}>
        <Button variant="outline" className="mt-2 w-fit" onClick={() => void query.refetch()}>
          <RotateCcw aria-hidden />
          {t.focus.views.again}
        </Button>
      </Notice>
    );
  }
  return (
    <div role="status" className="h-1">
      {query.isFetching && (
        <>
          <span className="sr-only">{t.focus.views.loading}</span>
          <WorkingLight className="w-full" />
        </>
      )}
    </div>
  );
}

interface SinceProps {
  name: Phrase | null;
  change: { value: string | null; unit: string | null } | null;
  percent?: { value: string | null; unit: string | null } | null;
  isGood: boolean | null;
}
/** Against the period before. */
export function SincePeriod({ name, change, percent, isGood }: SinceProps) {
  const { t, locale } = useI18n();
  const share = useShare();
  if (!change || !name || change.value === null) return null;
  const isSame = isZero(change);
  const Icon = isSame ? Minus : change.value.startsWith("-") ? ArrowDownRight : ArrowUpRight;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span
        className={cn(
          "inline-flex items-center gap-1 font-semibold",
          isGood === true && "text-safe",
          isGood === false && "text-urgent",
        )}
      >
        <Icon aria-hidden className="size-4 rtl:-scale-x-100" />
        {isSame ? t.focus.noChange : <SignedFigure figure={change} />}
        {!isSame && percent?.value != null && (
          <bdi dir="ltr" className="font-medium">
            {`(${percent.value.startsWith("-") ? "−" : "+"}${share({ ...percent, value: percent.value.replace("-", "") })})`}
          </bdi>
        )}
      </span>
      <span className="text-muted-foreground">
        <bdi>{t.focus.news.sincePeriod(name[locale])}</bdi>
      </span>
    </p>
  );
}

/** Against the file before. Never the same line as the one about the period before. */
export function SinceFile({ change }: { change: FileChange | null }) {
  const { t, locale } = useI18n();
  if (!change) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <FileClock aria-hidden className="size-4 shrink-0 text-primary" />
      <span className="sr-only">{t.focus.news.sinceFile}: </span>
      <span className="min-w-0 text-pretty">
        <bdi>{change.text[locale]}</bdi>
      </span>
      {change.isNew && <Badge tone="preview">{t.focus.news.isNew}</Badge>}
    </p>
  );
}

/** One sentence that leads a composition, and what stands beside it. */
export function Lead({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="heading-statement max-w-3xl text-balance">{children}</h3>
      {note && <div className="text-muted-foreground">{note}</div>}
    </div>
  );
}

/** A part of a composition with its own short title. */
export function Part({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title.replace(/[\u2066-\u2069]/g, "")}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <h3 className="heading-section">
          <bdi>{title}</bdi>
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function IconTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <Icon aria-hidden className="size-4 shrink-0 text-primary" />
      {children}
    </span>
  );
}
