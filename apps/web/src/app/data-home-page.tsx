import type { DatasetSummary, SavedViewSummary } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import {
  Bookmark,
  ChevronRight,
  FileUp,
  ListChecks,
  ShoppingBag,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { datasetsQuery, savedViewsQuery } from "@/features/datasets/queries";
import { useMe } from "@/features/session/session";
import { WorkspaceTitle } from "@/features/workspace/workspace-title";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

/** Where a person begins: their own data and views first, then examples, and last what they do with others. */
export function DataHomePage() {
  const { t } = useI18n();
  const words = t.data.home;
  const { permissions } = useMe();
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
      <div className="flex max-w-4xl flex-col gap-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 flex-1 basis-72">
            <WorkspaceTitle>{words.title}</WorkspaceTitle>
            <p className="mt-1 text-muted-foreground">{words.intro}</p>
          </div>
          {canImport && mine.length > 0 && <ImportButton />}
        </div>
        <Group title={words.mine}>
          {mine.length > 0 ? (
            <Rows>
              {mine.map((one) => (
                <DatasetRow
                  key={one.id}
                  dataset={one}
                  note={one.shared ? t.data.owner.sharedWithTeam : t.data.owner.onlyYou}
                />
              ))}
            </Rows>
          ) : (
            <div className="flex flex-col items-start gap-4 rounded-lg border px-5 py-6">
              <div>
                <p className="font-semibold">{words.nothing}</p>
                <p className="text-muted-foreground">
                  {canImport ? words.nothingHelp : words.cannotImport}
                </p>
              </div>
              {canImport && <ImportButton />}
            </div>
          )}
        </Group>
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
        <Group title={words.examples} help={words.examplesHelp}>
          <Rows>
            {examples.map((one) => (
              <DatasetRow key={one.id} dataset={one} />
            ))}
          </Rows>
        </Group>
        {permissions.includes("orders.read") && (
          <Group title={words.more} help={words.moreHelp}>
            <Rows>
              <Row to="/orders" icon={ShoppingBag} title={t.orders.label} note={words.orders} />
              <Row to="/tasks" icon={ListChecks} title={t.tasks.label} note={words.tasks} />
            </Rows>
          </Group>
        )}
      </div>
    </AppShell>
  );
}

function ImportButton() {
  const { t } = useI18n();
  return (
    <Button asChild>
      <Link to="/data/import">
        <FileUp aria-hidden />
        {t.data.import}
      </Link>
    </Button>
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
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {help && <p className="text-sm text-muted-foreground">{help}</p>}
      </div>
      {children}
    </section>
  );
}

const Rows = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y overflow-hidden rounded-lg border">{children}</ul>
);

function DatasetRow({ dataset, note }: { dataset: DatasetSummary; note?: string }) {
  return <Row to={`/data/${dataset.id}`} icon={Table2} title={dataset.title} note={note} />;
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
        className="group focus-ring flex min-h-14 items-center gap-4 px-4 py-3 -outline-offset-2! transition-colors hover:bg-accent"
      >
        <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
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
          className="size-4 shrink-0 text-muted-foreground group-hover:text-primary rtl:-scale-x-100"
        />
      </Link>
    </li>
  );
}
