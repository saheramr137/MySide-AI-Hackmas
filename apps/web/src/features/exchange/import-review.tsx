import type { OrderConflict, OrderImportPreview, OrderImportProblem } from "@myside/contracts";
import { ArrowRight, CircleCheck, FileWarning, GitCompareArrows } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { OrderTable } from "./order-table";

type Preview<Status> = Extract<OrderImportPreview, { status: Status }>;

/** What a file would do, in the words of the person who has to decide or to correct it. */
export function ImportReview({ preview }: { preview: OrderImportPreview }) {
  if (preview.status === "ready") return <Ready preview={preview} />;
  if (preview.status === "conflict") return <Conflicts conflicts={preview.conflicts} />;
  return <Problems problems={preview.problems} count={preview.problemCount} />;
}

function Ready({ preview }: { preview: Preview<"ready"> }) {
  const { t, formatNumber, formatList, formatDay } = useI18n();
  const words = t.exchange.importing;
  const { orders, known, repeated, day, ignoredColumns } = preview;
  const amount = (count: number) => t.exchange.orders(count, formatNumber);
  const cookies = orders.reduce((sum, { quantity }) => sum + quantity, 0);
  const facts = [
    known > 0 && words.known(amount(known)),
    repeated > 0 && words.repeated(amount(repeated)),
    day && words.day(formatDay(day)),
    // Names from the file can be in another direction than the sentence.
    ignoredColumns.length > 0 &&
      words.ignored(formatList(ignoredColumns.map((name) => `\u2068${name}\u2069`))),
  ].filter((fact) => typeof fact === "string");

  return (
    <div className="flex flex-col gap-4">
      {orders.length === 0 ? (
        <Notice icon={CircleCheck} title={words.nothingNew}>
          <p>{words.nothingNewHelp}</p>
        </Notice>
      ) : (
        <div>
          <p className="heading-lead">{words.ready(amount(orders.length))}</p>
          <p className="mt-0.5 text-pretty text-muted-foreground">
            {words.readyHelp(t.units.cookies(cookies, formatNumber))}
          </p>
        </div>
      )}
      {facts.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {facts.map((fact) => (
            <li key={fact} className="wrap-anywhere">
              {fact}
            </li>
          ))}
        </ul>
      )}
      {orders.length > 0 && (
        <OrderTable
          caption={words.ready(amount(orders.length))}
          rows={orders}
          numbers={[{ label: words.fields.quantity, value: ({ quantity }) => quantity }]}
        />
      )}
    </div>
  );
}

function Conflicts({ conflicts }: { conflicts: readonly OrderConflict[] }) {
  const { t, formatNumber, formatClockTime } = useI18n();
  const words = t.exchange.importing;
  const show = (field: OrderConflict["field"], value: string | number) =>
    typeof value === "number"
      ? formatNumber(value)
      : field === "pickupTime"
        ? formatClockTime(value)
        : value;
  const isOnlyFile = conflicts.every(({ against }) => against === "file");
  // Everything about one line together.
  const lines = [...new Set(conflicts.map(({ line }) => line))].map((line) =>
    conflicts.filter((conflict) => conflict.line === line),
  );

  return (
    <div className="flex flex-col gap-4">
      <Notice
        tone="urgent"
        icon={GitCompareArrows}
        title={isOnlyFile ? words.conflictWithFile : words.conflict}
      >
        <p>{words.conflictHelp}</p>
      </Notice>
      <ul className="@container divide-y overflow-hidden rounded-xl border">
        {lines.map((about) => {
          const [first] = about;
          return (
            first && (
              <li key={first.line} className="flex flex-col gap-3 p-4 @md:px-5">
                <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-semibold wrap-anywhere">
                    {words.order(`\u2068${first.number}\u2069`)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {words.line(formatNumber(first.line))}
                  </span>
                </p>
                {about.map(({ field, against, current, incoming }) => (
                  <dl key={field} className="grid grid-cols-2 gap-x-4 text-sm">
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">
                        {words.fields[field]}: {against === "file" ? words.earlier : words.here}
                      </dt>
                      <dd className="font-medium wrap-anywhere">
                        <bdi>{show(field, current)}</bdi>
                      </dd>
                    </div>
                    <div className="relative min-w-0 ps-8">
                      <ArrowRight
                        aria-hidden
                        className="absolute start-0 top-1/2 size-4 -translate-y-1/2 text-muted-foreground rtl:-scale-x-100"
                      />
                      <dt className="text-muted-foreground">{words.incoming}</dt>
                      <dd className="font-medium wrap-anywhere text-urgent">
                        <bdi>{show(field, incoming)}</bdi>
                      </dd>
                    </div>
                  </dl>
                ))}
              </li>
            )
          );
        })}
      </ul>
    </div>
  );
}

function Problems({ problems, count }: { problems: readonly OrderImportProblem[]; count: number }) {
  const { t, formatNumber } = useI18n();
  const words = t.exchange.importing;
  return (
    <div className="flex flex-col gap-4">
      <Notice tone="error" icon={FileWarning} title={words.invalid}>
        <p>{words.invalidHelp}</p>
      </Notice>
      <ul className="divide-y overflow-hidden rounded-xl border">
        {problems.map(({ line, column, reason }, index) => (
          <li key={index} className="flex flex-col gap-1 p-4">
            {(line !== null || column) && (
              <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                {line !== null && <span>{words.line(formatNumber(line))}</span>}
                {/* The name exactly as it must be in the file. */}
                {column && (
                  <bdi lang="en" className="font-medium text-foreground">
                    {column}
                  </bdi>
                )}
              </p>
            )}
            <p>{words.problems[reason]}</p>
          </li>
        ))}
      </ul>
      {count > problems.length && (
        <p className="text-sm text-muted-foreground">
          {words.more(formatNumber(count - problems.length))}
        </p>
      )}
    </div>
  );
}
