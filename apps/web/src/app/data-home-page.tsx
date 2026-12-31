import type { DatasetSummary, SavedViewSummary } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Bookmark,
  ChevronRight,
  FileUp,
  ListChecks,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react";
import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { PageBody, PageHeader } from "@/components/page-header";
import { Button, Point } from "@/components/ui/button";
import { datasetsQuery, savedViewsQuery } from "@/features/datasets/queries";
import { datasetSign } from "@/features/datasets/signs";
import { useMe } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";
import desk from "@/features/landing/photos/desk-1600.webp";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

/** Where a person begins: their own data and views first, then examples, and last what they do with others. */
export function DataHomePage() {
  const { t } = useI18n();
  const words = t.data.home;
  const hasSharedRecords = useMe().permissions.includes("orders.read");
  const list = useQuery(datasetsQuery);
  const kept = useQuery(savedViewsQuery);
  if (!list.data || !kept.data) return <PendingPage text={t.data} queries={[list, kept]} />;
  const { datasets, canImport } = list.data;
  const { views } = kept.data;
  const mine = datasets.filter((one) => one.mine);
  const theirs = datasets.filter((one) => !one.mine && one.source === "import");
  const examples = datasets.filter((one) => one.source === "example");

  return (
    <AppShell title={words.title} agent={null} agentSheet={null}>
      <PageHeader
        title={words.title}
        note={words.intro}
        actions={
          canImport &&
          mine.length > 0 && (
            <Button asChild>
              <Link to="/data/import">
                <FileUp aria-hidden />
                {t.data.import}
              </Link>
            </Button>
          )
        }
      />
      <PageBody>
        <div className="@container flex flex-col gap-9">
          {mine.length === 0 && <Nothing canImport={canImport} hasExamples={examples.length > 0} />}
          <div className="grid items-start gap-x-8 gap-y-9 empty:hidden @3xl:grid-cols-2">
            {mine.length > 0 && (
              <Group title={words.mine}>
                <Rows>
                  {mine.map((one) => (
                    <DatasetRow
                      key={one.id}
                      dataset={one}
                      note={one.shared ? t.data.owner.sharedWithTeam : t.data.owner.onlyYou}
                    />
                  ))}
                </Rows>
              </Group>
            )}
            {views.length > 0 && (
              <Group title={words.kept}>
                <Rows>
                  {views.map((view) => (
                    <ViewRow key={view.id} view={view} />
                  ))}
                </Rows>
              </Group>
            )}
            {theirs.length > 0 && (
              <Group title={words.shared}>
                <Rows>
                  {theirs.map((one) => (
                    <DatasetRow key={one.id} dataset={one} note={t.data.owner.sharedWithYou} />
                  ))}
                </Rows>
              </Group>
            )}
          </div>
          <div
            className={cn(
              "grid items-start gap-x-8 gap-y-9",
              hasSharedRecords && "@3xl:grid-cols-2",
            )}
          >
            {examples.length > 0 && (
              <Group title={words.examples} help={words.examplesHelp}>
                <Rows isWide={!hasSharedRecords}>
                  {examples.map((one) => (
                    <DatasetRow key={one.id} dataset={one} />
                  ))}
                </Rows>
              </Group>
            )}
            {hasSharedRecords && (
              <Group title={words.more} help={words.moreHelp}>
                <Rows>
                  <Row to="/orders" icon={ShoppingBag} title={t.orders.label} note={words.orders} />
                  <Row to="/tasks" icon={ListChecks} title={t.tasks.label} note={words.tasks} />
                </Rows>
              </Group>
            )}
          </div>
        </div>
      </PageBody>
    </AppShell>
  );
}

/** Before anything is there, the desk is empty, and the one thing to do is in the light. */
function Nothing({ canImport, hasExamples }: { canImport: boolean; hasExamples: boolean }) {
  const { t } = useI18n();
  const words = t.data.home;
  return (
    <section
      aria-label={words.mine}
      className="dark relative isolate flex min-h-80 flex-col justify-end overflow-clip rounded-xl bg-background p-5 text-foreground sm:min-h-60 sm:p-7"
    >
      {/* The words stand on the dark side of the desk, and the light falls on the other. On phones it falls above them. */}
      <img
        src={desk}
        alt=""
        width={1600}
        height={1200}
        className="absolute inset-0 -z-20 size-full -scale-x-100 object-cover object-[0%_50%] sm:object-[50%_34%] rtl:scale-x-100"
      />
      <span
        aria-hidden
        className="absolute inset-0 -z-10 bg-linear-to-t from-background from-40% via-background/70 via-62% to-transparent sm:from-background/90 sm:from-0% sm:via-background/20 sm:via-50%"
      />
      <span
        aria-hidden
        className="absolute inset-y-0 start-0 -z-10 w-3/4 bg-linear-to-r from-background/85 to-transparent max-sm:hidden rtl:bg-linear-to-l"
      />
      <h2 className="heading-lead max-w-prose">{words.nothing}</h2>
      <p className="mt-1 max-w-md text-pretty text-muted-foreground">
        {hasExamples
          ? canImport
            ? words.nothingHelp
            : words.cannotImport
          : canImport
            ? words.firstImport
            : words.noFiles}
      </p>
      {canImport && (
        <Button asChild className="mt-5 w-fit">
          <Link to="/data/import">
            {t.data.import}
            <Point icon={FileUp} />
          </Link>
        </Button>
      )}
    </section>
  );
}

interface GroupProps {
  title: string;
  help?: string;
  children: ReactNode;
}

function Group({ title, help, children }: GroupProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className="heading-section">
        {title}
      </h2>
      {help && <p className="text-sm text-pretty text-muted-foreground">{help}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/** One line for each, on the page itself. In two columns where nothing else is beside them. */
const Rows = ({ isWide = false, children }: { isWide?: boolean; children: ReactNode }) => (
  <ul className={cn("border-b *:border-t", isWide && "grid gap-x-8 @3xl:grid-cols-2")}>
    {children}
  </ul>
);

function DatasetRow({ dataset, note }: { dataset: DatasetSummary; note?: string }) {
  return (
    <Row to={`/data/${dataset.id}`} icon={datasetSign(dataset)} title={dataset.title} note={note} />
  );
}

function ViewRow({ view }: { view: SavedViewSummary }) {
  const { t } = useI18n();
  return (
    <Row
      to={`/data/views/${view.id}`}
      icon={Bookmark}
      title={view.title}
      note={view.datasetTitle ?? t.data.views.noDataset}
    />
  );
}

interface RowProps {
  to: string;
  icon: LucideIcon;
  title: string;
  note?: string | undefined;
}

function Row({ to, icon: Icon, title, note }: RowProps) {
  return (
    <li>
      <Link
        to={to}
        className="group focus-ring -mx-2.5 flex min-h-13 items-center gap-3.5 rounded-md px-2.5 py-2.5 -outline-offset-2! transition-colors hover:bg-subtle"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-primary transition-colors group-hover:bg-strong group-hover:text-strong-foreground">
          <Icon aria-hidden className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium wrap-anywhere">
            <bdi>{title}</bdi>
          </span>
          {note && (
            <span className="text-sm wrap-anywhere text-muted-foreground">
              <bdi>{note}</bdi>
            </span>
          )}
        </span>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
        />
      </Link>
    </li>
  );
}
