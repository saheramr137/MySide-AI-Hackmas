import type { DatasetSummary, SavedViewSummary } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Bookmark,
  ChevronRight,
  FileUp,
  Flag,
  ListChecks,
  Scale,
  ShoppingBag,
  Target,
  type LucideIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { PageBody, PageHeader } from "@/components/page-header";
import { Button, Point } from "@/components/ui/button";
import { datasetsQuery, savedViewsQuery } from "@/features/datasets/queries";
import { datasetSign } from "@/features/datasets/signs";
import { AgentSheet } from "@/features/agent/agent-sheet";
import { useAgentSheet } from "@/features/agent/use-agent-sheet";
import { HomeAgent, useHomeConversation } from "@/features/focus/home-agent";
import { MySide } from "@/features/focus/my-side";
import { keepWish, readWish } from "@/features/focus/wish";
import { useMe, useStartDemo } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";
import { signInOptionsQuery } from "@/lib/queries";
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
  const conversation = useHomeConversation();
  const last = conversation.turns.at(-1);
  const place = useAgentSheet(
    !last || last.reply.phase === "thinking" ? null : { id: last.id, isOnPage: false },
  );
  if (!list.data || !kept.data) return <PendingPage text={t.data} queries={[list, kept]} />;
  const { datasets, canImport } = list.data;
  const { views } = kept.data;
  const mine = datasets.filter((one) => one.mine);
  const theirs = datasets.filter((one) => !one.mine && one.source === "import");
  const examples = datasets.filter((one) => one.source === "example");
  const agent = (
    <HomeAgent conversation={conversation} canImport={canImport} hasData={datasets.length > 0} />
  );

  return (
    <AppShell
      title={words.title}
      agent={agent}
      agentSheet={
        <AgentSheet
          place={place}
          open={t.focus.home.agent.label}
          description={t.focus.home.agent.promise}
        >
          {agent}
        </AgentSheet>
      }
      agentPlace={place}
      onAsk={datasets.length > 0 ? conversation.send : undefined}
    >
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
          <MySide
            hasData={datasets.length > 0}
            onTell={() => {
              place.setIsWanted(true);
              // The box is there as soon as the agent is, also in its sheet.
              setTimeout(() => {
                document
                  .querySelector<HTMLElement>("aside textarea, [role=dialog] textarea")
                  ?.focus();
              }, 50);
            }}
          />
          {/* Whoever can bring nothing has the examples below, and needs no picture of an empty desk. */}
          {mine.length === 0 &&
            (canImport || examples.length === 0 ? (
              <Nothing canImport={canImport} hasExamples={examples.length > 0} />
            ) : (
              <p className="max-w-prose text-pretty text-muted-foreground">{words.cannotImport}</p>
            ))}
          {canImport && datasets.length === 0 && <FirstFocus />}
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
  const isVisitor = Boolean(useMe().demo);
  const options = useQuery(signInOptionsQuery);
  /** Made-up data in a workspace of its own, in this tab. The account and what is in it stay as they are. */
  const demo = useStartDemo();
  const hasDemo = !hasExamples && !isVisitor && options.data?.visitorDemo === true;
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
            ? t.focus.home.noneEmpty
            : words.noFiles}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        {canImport && (
          <Button asChild className="w-fit">
            <Link to="/data/import">
              {t.data.import}
              <Point icon={FileUp} />
            </Link>
          </Button>
        )}
        {hasDemo && (
          <Button variant="outline" disabled={demo.isPending} onClick={() => demo.mutate()}>
            {t.focus.home.examples}
          </Button>
        )}
      </div>
    </section>
  );
}

const WISH_ICONS = { goal: Target, flag: Flag, metrics: Scale } as const;

/** What they want from their data can be said before it is there. The form for it is open when the file has come. */
function FirstFocus() {
  const { t } = useI18n();
  const words = t.focus.home.first;
  const [wish, setWish] = useState(readWish);
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <h2 id={id} className="heading-section">
          {words.title}
        </h2>
        <p className="text-sm text-pretty text-muted-foreground">{words.help}</p>
      </div>
      <ul className="grid gap-px overflow-hidden rounded-xl border bg-border @2xl:grid-cols-3">
        {(["goal", "flag", "metrics"] as const).map((kind) => {
          const Icon = WISH_ICONS[kind];
          const isChosen = wish === kind;
          return (
            <li key={kind} className="flex">
              <button
                type="button"
                aria-pressed={isChosen}
                onClick={() => {
                  keepWish(isChosen ? null : kind);
                  setWish(isChosen ? null : kind);
                }}
                className="focus-ring flex flex-1 cursor-pointer flex-col gap-2 bg-card p-5 text-start -outline-offset-2! transition-colors hover:bg-subtle aria-pressed:bg-accent"
              >
                <span className="flex items-center justify-between">
                  <Icon aria-hidden className="size-5 text-primary" />
                  {isChosen && <span aria-hidden className="size-2 rounded-full bg-you" />}
                </span>
                <span className="font-semibold">{words.options[kind].title}</span>
                <span className="text-sm text-pretty text-muted-foreground">
                  {words.options[kind].help}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {wish && words.noted}
      </p>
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
