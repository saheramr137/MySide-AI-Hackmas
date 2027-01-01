import type { RecordsView } from "@myside/contracts";
import { cn } from "cn";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { segment, segments } from "@/components/ui/segments";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { CellText } from "@/features/datasets/figure";
import { useDeviceChoice } from "@/hooks/use-device-choice";
import { DESKTOP, useMedia } from "@/hooks/use-media";
import { useI18n } from "@/i18n/i18n";
import { useExplore } from "../queries";
import type { Subset } from "../use-place";
import { Why } from "../why";
import { Arriving, type ScreenProps } from "./shared";

type Record_ = RecordsView["rows"][number];
type Sort = NonNullable<RecordsView["sort"]>;

/** The records themselves. They can be sorted and opened, and a record stays the same one however it is shown. */
export function RecordsScreen({ datasetId, source, focus, place }: ScreenProps) {
  const { t, locale, formatNumber } = useI18n();
  const words = t.focus.records;
  const isDesktop = useMedia(DESKTOP);
  const period = (focus.goal?.progress.facts ?? focus.exceptions?.facts ?? focus.compare?.facts)
    ?.period;
  const subset: Subset = place.place.subset ?? { kind: "period", period: period ?? null };
  const [sort, setSort] = useState<Sort | null>(null);
  const [isDense, setDense] = useDeviceChoice("myside-records-dense");
  const [isTableWanted, setTableWanted] = useDeviceChoice("myside-records-table");
  const isTable = isDesktop || isTableWanted;
  const [openId, setOpenId] = useState<string | null>(null);
  const explored = useExplore(datasetId, focus.version, {
    ...{ view: "records", subset },
    ...(sort && { sort }),
  });
  const view = explored.data?.records;
  if (!view) return <Arriving query={explored} />;
  const { columns, rows, total, facts } = view;
  const open = rows.find(({ id }) => id === openId) ?? (isDesktop ? (rows[0] ?? null) : null);
  const order = sort ?? view.sort;
  const sortBy = (field: string) =>
    setSort({
      field,
      direction: order?.field === field && order.direction === "desc" ? "asc" : "desc",
    });
  const step = (by: number) => {
    const at = rows.findIndex(({ id }) => id === open?.id);
    setOpenId(rows[at + by]?.id ?? open?.id ?? null);
  };
  const detail = open && <Detail columns={columns} record={open} rows={rows} onStep={step} />;
  return (
    <div className="@container flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div>
          <h3 className="heading-lead">
            <bdi>{view.title[locale]}</bdi>
          </h3>
          <p className="text-sm text-muted-foreground">
            {total > rows.length
              ? words.some(formatNumber(rows.length), formatNumber(total))
              : t.data.records(formatNumber(total))}
          </p>
        </div>
        {isDesktop ? (
          <Choice
            label={words.density}
            options={[
              [words.roomy, false],
              [words.dense, true],
            ]}
            value={isDense}
            onChoose={setDense}
          />
        ) : (
          <Choice
            label={words.density}
            options={[
              [words.cards, false],
              [words.table, true],
            ]}
            value={isTableWanted}
            onChoose={setTableWanted}
          />
        )}
      </div>
      <Arriving query={explored} />
      {rows.length === 0 ? (
        <p className="rounded-xl border px-5 py-8 text-muted-foreground">{words.none}</p>
      ) : isTable ? (
        <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_19rem]">
          <Table
            view={view}
            order={order}
            openId={open?.id ?? null}
            isDense={isDense || !isDesktop}
            onSort={sortBy}
            onOpen={setOpenId}
          />
          {isDesktop && detail && (
            <aside aria-label={words.one} className="rounded-xl border p-5 @4xl:sticky @4xl:top-24">
              {detail}
            </aside>
          )}
        </div>
      ) : (
        <Cards view={view} onOpen={setOpenId} />
      )}
      {!isDesktop && (
        <Sheet open={openId !== null} onOpenChange={(isOpen) => !isOpen && setOpenId(null)}>
          <SheetContent
            side="bottom"
            closeLabel={words.close}
            className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>{words.one}</SheetTitle>
              <SheetDescription>{view.title[locale]}</SheetDescription>
            </SheetHeader>
            <div className="p-5 pt-6">{detail}</div>
          </SheetContent>
        </Sheet>
      )}
      <Why facts={facts} source={source} />
    </div>
  );
}

function Choice({
  label,
  options,
  value,
  onChoose,
}: {
  label: string;
  options: readonly (readonly [string, boolean])[];
  value: boolean;
  onChoose: (value: boolean) => void;
}) {
  return (
    <fieldset className={segments}>
      <legend className="sr-only">{label}</legend>
      {options.map(([name, one]) => (
        <button
          key={name}
          type="button"
          aria-pressed={value === one}
          className={segment}
          onClick={() => onChoose(one)}
        >
          {name}
        </button>
      ))}
    </fieldset>
  );
}

function Table({
  view,
  order,
  openId,
  isDense,
  onSort,
  onOpen,
}: {
  view: RecordsView;
  order: Sort | null;
  openId: string | null;
  isDense: boolean;
  onSort: (field: string) => void;
  onOpen: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const words = t.focus.records;
  const cell = cn("px-3 first:ps-4 last:pe-4", isDense ? "py-1.5 text-sm" : "py-3");
  return (
    <div
      role="region"
      aria-label={view.title[locale].replace(/[\u2066-\u2069]/g, "")}
      tabIndex={0}
      data-scrolls
      className="focus-ring max-h-[70dvh] overflow-auto rounded-xl border"
    >
      <table className="w-full">
        <thead className="sticky top-0 z-1 bg-subtle">
          <tr className="text-sm text-muted-foreground">
            {view.columns.map(({ name, isNumeric }) => {
              const isOrder = order?.field === name;
              const Icon = !isOrder ? ArrowUpDown : order.direction === "asc" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={name}
                  scope="col"
                  aria-sort={
                    isOrder ? (order.direction === "asc" ? "ascending" : "descending") : "none"
                  }
                  className="p-1 first:ps-2 last:pe-2"
                >
                  <button
                    type="button"
                    title={words.sort(name)}
                    onClick={() => onSort(name)}
                    className={cn(
                      "focus-ring flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium whitespace-nowrap hover:text-foreground max-lg:min-h-11",
                      isNumeric && "flex-row-reverse",
                      isOrder && "text-foreground",
                    )}
                  >
                    <bdi>{name}</bdi>
                    <Icon
                      aria-hidden
                      className={cn("size-3.5 shrink-0", !isOrder && "opacity-50")}
                    />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row, index) => (
            <tr
              key={row.id}
              data-open={row.id === openId || undefined}
              className="cursor-pointer border-t transition-colors hover:bg-subtle data-open:bg-accent"
              onClick={() => onOpen(row.id)}
            >
              {row.cells.map((value, place) => (
                <td
                  key={place}
                  className={cn(cell, view.columns[place]?.isNumeric && "text-end tabular-nums")}
                >
                  {place === 0 ? (
                    <button
                      type="button"
                      data-control={`record-${index}`}
                      aria-label={words.open(String(value ?? words.one))}
                      aria-current={row.id === openId || undefined}
                      className="focus-ring cursor-pointer rounded-sm font-medium underline-offset-4 hover:underline"
                    >
                      <CellText value={value} />
                    </button>
                  ) : (
                    <CellText value={value} />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What names a record: its first column, and the next two beside it. */
function Cards({ view, onOpen }: { view: RecordsView; onOpen: (id: string) => void }) {
  const { columns, rows } = view;
  const { t } = useI18n();
  return (
    <ul className="divide-y rounded-xl border">
      {rows.map(({ id, cells }, index) => (
        <li key={id}>
          <button
            type="button"
            data-control={`record-${index}`}
            onClick={() => onOpen(id)}
            className="focus-ring flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-3.5 text-start"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-semibold">
                <CellText value={cells[0] ?? null} />
              </span>
              <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
                {columns.slice(1, 5).map(({ name }, place) => (
                  <span key={name}>
                    <bdi className="text-muted-foreground">{name}</bdi>{" "}
                    <CellText value={cells[place + 1] ?? null} />
                  </span>
                ))}
              </span>
            </span>
            <span className="sr-only">{t.focus.records.open(String(cells[0] ?? ""))}</span>
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100"
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Detail({
  columns,
  record,
  rows,
  onStep,
}: {
  columns: RecordsView["columns"];
  record: Record_;
  rows: readonly Record_[];
  onStep: (by: number) => void;
}) {
  const { t, formatNumber } = useI18n();
  const words = t.focus.records;
  const at = rows.findIndex(({ id }) => id === record.id);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2 max-lg:pe-10">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground tabular-nums">
            {words.of(formatNumber(at + 1), formatNumber(rows.length))}
          </p>
          <h4 className="heading-section wrap-anywhere" aria-live="polite">
            <CellText value={record.cells[0] ?? null} />
          </h4>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={words.previous}
            disabled={at <= 0}
            onClick={() => onStep(-1)}
          >
            <ChevronLeft aria-hidden className="rtl:-scale-x-100" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={words.next}
            disabled={at >= rows.length - 1}
            onClick={() => onStep(1)}
          >
            <ChevronRight aria-hidden className="rtl:-scale-x-100" />
          </Button>
        </div>
      </div>
      <dl className="grid gap-x-5 gap-y-3 border-t pt-4 @md:grid-cols-3 @4xl:grid-cols-1">
        {columns.map(({ name }, place) => (
          <div key={name}>
            <dt className="text-sm text-muted-foreground">
              <bdi>{name}</bdi>
            </dt>
            <dd className="font-medium wrap-anywhere">
              <CellText value={record.cells[place] ?? null} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
