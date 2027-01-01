import type { FocusItem } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Trash2 } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { PageBody, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { KnownItem, Failed } from "@/features/focus/known";
import { focusListQuery, useClearFocus } from "@/features/focus/queries";
import { Remembered } from "@/features/memory/remembered";
import { SearchCopy } from "@/features/memory/search-copy";
import { useMe } from "@/features/session/session";
import { useI18n } from "@/i18n/i18n";
import { AppShell } from "./app-shell";
import { PendingPage } from "./pending-page";

/** Everything that MySide remembers about one person: what it says, where it holds, and how to change or forget it. */
export function MemoryPage() {
  const { t } = useI18n();
  const words = t.focus.memory;
  const hasTeam = useMe().permissions.includes("orders.read");
  const query = useQuery(focusListQuery);
  const [isClearing, setClearing] = useState(false);
  const [isCleared, setCleared] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  if (!query.data) return <PendingPage text={t.data.views.pending} queries={[query]} />;
  const { items } = query.data;
  const isLayout = ({ content }: FocusItem) =>
    content.kind === "layout" || content.kind === "first_view";
  const watching = items.filter(({ watch }) => watch !== null);
  const rules = items.filter((item) => item.watch === null && !isLayout(item));
  const layouts = items.filter((item) => item.watch === null && isLayout(item));
  return (
    <AppShell title={words.title} agent={null} agentSheet={null}>
      <PageHeader
        title={words.title}
        note={words.intro}
        back={{ to: "/data", label: t.data.home.back }}
        actions={
          items.length > 0 && (
            <Button
              ref={opener}
              variant="outline"
              aria-expanded={isClearing}
              onClick={() => {
                setCleared(false);
                setClearing(!isClearing);
              }}
            >
              <Trash2 aria-hidden />
              {words.clear}
            </Button>
          )
        }
      />
      <PageBody>
        <div className="@container flex max-w-5xl flex-col gap-9">
          {isClearing && (
            <Clear
              items={items}
              onDone={(done) => {
                setClearing(false);
                setCleared(done);
                opener.current?.focus();
                if (done) document.getElementById("workspace-title")?.focus();
              }}
            />
          )}
          <div role="status" className="empty:hidden">
            {isCleared && <Notice tone="safe" icon={Check} title={words.cleared} />}
          </div>
          {items.length === 0 && (
            <section className="flex flex-col items-start gap-3 rounded-xl border p-6">
              <h2 className="heading-lead">{words.none}</h2>
              <p className="max-w-prose text-pretty text-muted-foreground">{words.noneHelp}</p>
              <Button asChild>
                <Link to="/data">
                  {words.goToData}
                  <ArrowRight aria-hidden className="rtl:-scale-x-100" />
                </Link>
              </Button>
            </section>
          )}
          <Items title={words.watching} help={words.watchingHelp} items={watching} />
          <Items title={words.rules} items={rules} />
          <Items title={words.layout} help={t.focus.views.onlyLook} items={layouts} />
          {hasTeam && (
            <Group title={words.team} help={words.teamHelp}>
              <Remembered />
            </Group>
          )}
          {/* For everybody: it is about the situations of one's own data as well. */}
          <SearchCopy />
        </div>
      </PageBody>
    </AppShell>
  );
}

function Group({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <h2 id={id} className="heading-section">
          {title}
        </h2>
        {help && <p className="max-w-prose text-sm text-pretty text-muted-foreground">{help}</p>}
      </div>
      {children}
    </section>
  );
}

function Items({
  title,
  help,
  items,
}: {
  title: string;
  help?: string;
  items: readonly FocusItem[];
}) {
  if (items.length === 0) return null;
  return (
    <Group title={title} {...(help !== undefined && { help })}>
      <ul aria-label={title} className="divide-y rounded-xl border bg-card">
        {items.map((item, index) => (
          <KnownItem
            key={`${item.id}-${item.version}`}
            item={item}
            isEverywhere
            isSaidAgain={items[index - 1]?.said === item.said}
          />
        ))}
      </ul>
    </Group>
  );
}

/** Forgetting cannot be undone, so it asks what is meant, and says what stays. Nothing is chosen before the person has done it. */
function Clear({
  items,
  onDone,
}: {
  items: readonly FocusItem[];
  onDone: (isDone: boolean) => void;
}) {
  const { t } = useI18n();
  const words = t.focus.memory;
  const id = useId();
  const clear = useClearFocus();
  const [scope, setScope] = useState<string | null>(null);
  const datasets = [
    ...new Map(items.flatMap(({ dataset }) => (dataset ? [[dataset.id, dataset.title]] : []))),
  ];
  const choices: [string, string][] = [
    ["everything", words.clearAll],
    ...datasets.map(([key, title]): [string, string] => [
      key,
      words.clearOne(`\u2068${title}\u2069`),
    ]),
  ];
  return (
    <form
      aria-labelledby={id}
      className="flex animate-arrive flex-col gap-4 rounded-xl border border-destructive/40 p-5 motion-reduce:animate-none"
      onSubmit={(event) => {
        event.preventDefault();
        if (scope === null) return;
        clear.mutate(
          { scope: scope === "everything" ? "everything" : { datasetId: scope } },
          { onSuccess: () => onDone(true) },
        );
      }}
      onKeyDown={(event) => event.key === "Escape" && onDone(false)}
    >
      <h2 id={id} className="heading-section">
        {words.clearTitle}
      </h2>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-col gap-1">
        {choices.map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-9 w-fit cursor-pointer items-center gap-3 max-lg:min-h-11"
          >
            <input
              type="radio"
              name={id}
              value={value}
              checked={scope === value}
              className="focus-ring size-4 accent-primary"
              onChange={() => setScope(value)}
            />
            <bdi>{label}</bdi>
          </label>
        ))}
      </div>
      <p className="text-sm text-pretty text-muted-foreground">{words.clearKeeps}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" disabled={scope === null || clear.isPending}>
          {words.clearYes}
        </Button>
        <Button type="button" variant="outline" onClick={() => onDone(false)}>
          {words.clearNo}
        </Button>
      </div>
      {clear.isError && <Failed />}
    </form>
  );
}
