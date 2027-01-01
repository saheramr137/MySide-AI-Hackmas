import type { ExceptionsView } from "@myside/contracts";
import { cn } from "cn";
import { ChevronDown, ChevronRight, Crosshair, Search } from "lucide-react";
import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, Point } from "@/components/ui/button";
import { GroupText } from "@/features/datasets/figure";
import { DESKTOP, useMedia } from "@/hooks/use-media";
import { useI18n } from "@/i18n/i18n";
import { plainText, useShare } from "../figures";
import { useChangeFocus, useExplore } from "../queries";
import { Why } from "../why";
import { Arriving, itemIn, MAIN_FIGURE, Part, SinceFile, type ScreenProps } from "./shared";
import { TryAmount } from "./try-amount";

const MOST_MARKS = 90;

/** How many records are over a limit, of those that can be judged, where they are, and what another limit would find. */
export function ExceptionsScreen({ datasetId, source, focus, place }: ScreenProps) {
  const { t, locale, formatNumber } = useI18n();
  const words = t.focus.exceptions;
  const share = useShare();
  const { whatIf = null, itemId } = place.place;
  const wanted = itemId ?? focus.exceptions?.itemId ?? "";
  const isOther = wanted !== focus.exceptions?.itemId;
  const isTrying = whatIf !== null;
  const explored = useExplore(
    datasetId,
    focus.version,
    isOther || isTrying
      ? { view: "exceptions", itemId: wanted, ...(isTrying && { value: whatIf }) }
      : null,
  );
  const change = useChangeFocus(wanted);
  const view =
    (isOther || isTrying ? explored.data?.exceptions : focus.exceptions) ?? focus.exceptions;
  if (!view?.itemId) return null;
  const { exceptions, known, unknown, rate, by, groups, concentration, facts } = view;
  const item = itemIn(focus, view.itemId);
  const content = item?.content.kind === "flag" ? item.content : null;
  const inspect = (of: "exceptions" | "unknown", label?: string | boolean | null) =>
    place.open("records", {
      from: "exceptions",
      whatIf,
      subset: {
        ...{ kind: "exceptions", itemId: view.itemId ?? "", of },
        ...(whatIf !== null && { value: whatIf }),
        ...(label !== undefined && { label }),
      },
    });
  return (
    <div className="@container flex flex-col gap-8">
      <div className="grid gap-x-10 gap-y-7 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h3 className="heading-lead">
              <bdi>{view.title[locale]}</bdi>
            </h3>
            {isTrying && <Badge tone="preview">{t.focus.trial.badge}</Badge>}
            {!facts.isComplete && <Badge>{t.focus.status.open}</Badge>}
          </div>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
            <p className="heading-statement tabular-nums" style={MAIN_FIGURE}>
              {formatNumber(exceptions)}{" "}
              <span className="text-muted-foreground">{words.of(formatNumber(known))}</span>
            </p>
            <p className="pb-1 text-muted-foreground">
              {words.known}
              {rate.value !== null && (
                <>
                  {" · "}
                  <bdi className="font-semibold text-foreground">{share(rate)}</bdi>
                </>
              )}
            </p>
          </div>
          <Marks view={view} />
          {unknown > 0 && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-pretty text-muted-foreground">
              <span>
                <span className="font-medium text-foreground">
                  {words.unknown(formatNumber(unknown))}
                </span>
                . {words.unknownHelp}
              </span>
              <Button
                variant="link"
                size="inline"
                data-control="unknown"
                onClick={() => inspect("unknown")}
              >
                {words.inspectUnknown}
              </Button>
            </p>
          )}
          <SinceFile change={view.fileChange} />
          {exceptions > 0 && (
            <Button className="w-fit" data-control="inspect" onClick={() => inspect("exceptions")}>
              {words.inspect}
              <Point icon={Search} />
            </Button>
          )}
        </div>
        <Distribution view={view}>
          {content && (
            <TryAmount
              key={view.itemId}
              title={words.trying}
              help={words.help}
              label={words.limit}
              unit={view.value.unit}
              saved={content.value}
              canBeZero
              value={whatIf}
              most={Math.max(
                ...view.distribution.map(({ to }) => Number(to)),
                Number(content.value) * 1.5,
                1,
              )}
              onTry={(amount) => place.note({ whatIf: amount })}
              saveLabel={words.save}
              isSaving={change.isPending}
              hasFailed={change.isError}
              onSave={(value) =>
                item &&
                change.mutate(
                  { version: item.version, content: { ...content, value } },
                  { onSuccess: () => place.note({ whatIf: null }) },
                )
              }
            >
              {!explored.isPlaceholderData && (
                <p className="rounded-lg bg-proposed p-3 text-pretty">
                  <bdi>{view.text[locale]}</bdi>
                </p>
              )}
            </TryAmount>
          )}
        </Distribution>
      </div>
      {(isOther || isTrying) && <Arriving query={explored} />}
      {by !== null && groups.length > 0 && (
        <Part title={words.groups(`\u2068${by}\u2069`)}>
          {concentration && (
            <p className="flex items-start gap-3 rounded-xl border border-primary/40 bg-subtle p-4 text-pretty">
              <Crosshair aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              <bdi className="max-w-prose">{concentration.text[locale]}</bdi>
            </p>
          )}
          <ul className="border-b *:border-t">
            {groups.map((group, index) => {
              const { label, exceptions: own, known: all, unknown: open } = group;
              const isMain = concentration !== null && label === concentration.label;
              return (
                <li key={String(label)}>
                  <button
                    type="button"
                    disabled={own === 0}
                    data-control={`group-${index}`}
                    onClick={() => inspect("exceptions", label)}
                    className="focus-ring -mx-2.5 grid w-[calc(100%+1.25rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-1.5 rounded-md px-2.5 py-3 text-start transition-colors hover:bg-subtle disabled:cursor-default disabled:hover:bg-transparent @2xl:grid-cols-[12rem_minmax(0,1fr)_13rem_auto]"
                  >
                    <span className="min-w-0 font-medium wrap-anywhere">
                      <GroupText value={label} />
                      {isMain && (
                        <Badge tone="urgent" className="ms-2 align-middle">
                          {words.here}
                        </Badge>
                      )}
                      {open > 0 && (
                        <span className="block text-sm font-normal text-muted-foreground">
                          {words.unknown(formatNumber(open))}
                        </span>
                      )}
                    </span>
                    <span
                      aria-hidden
                      className="flex h-3 gap-0.5 overflow-clip rounded-full bg-muted @max-2xl:order-last @max-2xl:col-span-full"
                    >
                      <span
                        className="bg-unit-1 transition-[width] duration-500 ease-out motion-reduce:transition-none"
                        style={{ width: `${all === 0 ? 0 : (own / all) * 100}%` }}
                      />
                    </span>
                    <span className="text-end font-semibold tabular-nums">
                      {words.groupOf(formatNumber(own), formatNumber(all))}
                      {/* How often it is so here, and how many of all of them are here. */}
                      <span className="block text-sm font-normal text-muted-foreground">
                        <bdi>{words.rate(share(group.rate))}</bdi>
                        {group.share.value !== null && (
                          <>
                            {" · "}
                            <bdi>{words.share(share(group.share))}</bdi>
                          </>
                        )}
                      </span>
                    </span>
                    <ChevronRight
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground rtl:-scale-x-100",
                        own === 0 && "invisible",
                      )}
                    />
                    {own > 0 && <span className="sr-only">. {words.inspect}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </Part>
      )}
      <Why facts={facts} source={source} item={item} />
    </div>
  );
}

/** One mark for each record: over the limit, within it, or not known. With many of them, one line with the same parts. */
function Marks({ view }: { view: ExceptionsView }) {
  const { locale } = useI18n();
  const { exceptions, known, unknown } = view;
  const all = known + unknown;
  const label = plainText(view.text[locale]);
  if (all > MOST_MARKS) {
    const part = (count: number, className: string) => (
      <span className={className} style={{ width: `${(count / all) * 100}%` }} />
    );
    return (
      <div role="img" aria-label={label} className="flex h-4 gap-0.5 overflow-clip rounded-full">
        {part(exceptions, "bg-unit-1")}
        {part(known - exceptions, "bg-muted")}
        {part(unknown, "border border-dashed border-input")}
      </div>
    );
  }
  return (
    <div role="img" aria-label={label} className="flex flex-wrap gap-2">
      {Array.from({ length: all }, (_, index) => (
        <span
          key={index}
          className={cn(
            "size-5 rounded-full",
            index < exceptions
              ? "bg-unit-1 shadow-unit"
              : index < known
                ? "bg-input"
                : "border-2 border-dashed border-input",
          )}
        />
      ))}
    </div>
  );
}

function Distribution({ view, children }: { view: ExceptionsView; children: React.ReactNode }) {
  const { t, formatDecimal, formatNumber } = useI18n();
  const words = t.focus.exceptions;
  const isDesktop = useMedia(DESKTOP);
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const isShown = isDesktop || isOpen;
  const most = Math.max(...view.distribution.map(({ count }) => count), 1);
  const name = ({ from, to }: ExceptionsView["distribution"][number]) =>
    from === to ? formatDecimal(from) : `${formatDecimal(from)}–${formatDecimal(to)}`;
  return (
    <div className="flex h-fit min-w-0 flex-col gap-4 rounded-xl border p-5">
      {isDesktop ? (
        <h3 className="heading-section">{words.distribution}</h3>
      ) : (
        <Button
          variant="link"
          size="inline"
          className="w-fit"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => setOpen(!isOpen)}
        >
          {words.distribution}
          <ChevronDown aria-hidden className={isOpen ? "rotate-180" : undefined} />
        </Button>
      )}
      <div id={id} hidden={!isShown} className="flex flex-col gap-5 [&[hidden]]:hidden">
        {view.distribution.length > 0 && (
          <ul aria-label={words.distribution} className="flex h-40 items-end gap-1.5 border-b">
            {view.distribution.map((bin) => (
              <li
                key={bin.from + bin.to}
                className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
              >
                <span aria-hidden className="text-xs font-semibold tabular-nums">
                  {bin.count > 0 ? formatNumber(bin.count) : ""}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "w-full max-w-14 rounded-t-md transition-[height] duration-500 ease-out motion-reduce:transition-none",
                    bin.isException ? "bg-unit-1" : "bg-input",
                  )}
                  style={{ height: `${(bin.count / most) * 78}%` }}
                />
                <span className="sr-only">
                  {name(bin)}: {words.times(formatNumber(bin.count))}
                </span>
              </li>
            ))}
          </ul>
        )}
        {view.distribution.length > 0 && (
          <div aria-hidden className="-mt-4 flex gap-1.5 text-center text-xs text-muted-foreground">
            {view.distribution.map((bin) => (
              <span key={bin.from + bin.to} className="min-w-0 flex-1 truncate tabular-nums">
                {name(bin)}
              </span>
            ))}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
