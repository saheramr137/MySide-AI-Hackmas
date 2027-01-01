import type { DatasetSummary } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  ArrowRight,
  Bookmark,
  Brain,
  FileUp,
  Languages,
  ListChecks,
  LogOut,
  Moon,
  Search,
  Settings,
  ShoppingBag,
  Sun,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { BrandMark } from "@/components/brand";
import { Kbd } from "@/components/ui/kbd";
import { datasetsQuery, savedViewsQuery } from "@/features/datasets/queries";
import { datasetSign } from "@/features/datasets/signs";
import { useMe, useSignOut } from "@/features/session/session";
import { useLanguage } from "@/features/settings/use-preferences";
import { useTheme } from "@/hooks/use-theme";
import { useI18n } from "@/i18n/i18n";

/** What opens it, in the words of the person's own keyboard. */
export const SHORTCUT = /mac|iphone|ipad/i.test(navigator.userAgent) ? "⌘ K" : "Ctrl K";

interface CommandMenuProps {
  /** What is typed, or null while it is closed. */
  text: string | null;
  onText: (text: string | null) => void;
  /** Sends a request to the agent of the page, if it has one. */
  onAsk?: ((request: string) => void) | undefined;
}

/** Every page, everything the person has kept or brought, and what can be done from anywhere. Only what exists. */
export function CommandMenu({ text, onText, onAsk }: CommandMenuProps) {
  /** Where the keyboard was. The page can be another one by the time this closes. */
  const before = useRef<Element | null>(null);
  return (
    <Dialog.Root open={text !== null} onOpenChange={(isOpen) => onText(isOpen ? "" : null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade motion-reduce:animate-none!" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            before.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const { current } = before;
            const isThere = current instanceof HTMLElement && current !== document.body;
            const target = isThere && current.isConnected ? current : null;
            (target ?? document.getElementById("workspace-title"))?.focus();
          }}
          className="fixed inset-x-3 top-3 z-50 mx-auto flex max-h-[min(36rem,85dvh)] max-w-xl flex-col overflow-clip rounded-xl bg-popover text-popover-foreground shadow-popover outline-none data-[state=open]:animate-appear motion-reduce:animate-none! sm:top-[14dvh]"
        >
          <Commands text={text ?? ""} onText={onText} onAsk={onAsk} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface Command {
  id: string;
  icon: LucideIcon | typeof BrandMark;
  title: string;
  note?: string | undefined;
  run: () => void;
}

interface Group {
  title: string;
  commands: Command[];
}

/** So that "إعدادات" finds "الإعدادات", and "resume" finds "Résumé". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\p{M}\u0640]/gu, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLocaleLowerCase();

function Commands({ text, onText, onAsk }: CommandMenuProps & { text: string }) {
  const { t } = useI18n();
  const words = t.shell.commands;
  const [active, setActive] = useState(0);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);

  const wanted = plain(text).split(/\s+/).filter(Boolean);
  const found = useCommands()
    .map(({ title, commands }) => ({
      title,
      commands: commands.filter((command) => {
        const name = plain(`${command.title} ${command.note ?? ""} ${title}`);
        return wanted.every((word) => name.includes(word));
      }),
    }))
    .filter(({ commands }) => commands.length > 0);
  const request = text.trim();
  if (onAsk && request) {
    found.push({
      title: words.ask,
      commands: [
        {
          id: "ask",
          icon: BrandMark,
          title: request,
          note: words.previewFirst,
          run: () => onAsk(request),
        },
      ],
    });
  }
  const all = found.flatMap(({ commands }) => commands);
  const current = all[Math.min(active, all.length - 1)];

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [current?.id]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onText(null);
    command.run();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || all.length === 0) return;
    const last = all.length - 1;
    const next = {
      ArrowDown: active >= last ? 0 : active + 1,
      ArrowUp: active <= 0 ? last : active - 1,
      Home: text ? undefined : 0,
      End: text ? undefined : last,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActive(next);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      run(current);
    }
  };

  return (
    <>
      <Dialog.Title className="sr-only">{words.title}</Dialog.Title>
      <div className="flex shrink-0 items-center gap-3 border-b px-4">
        <Search aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
        <input
          type="text"
          role="combobox"
          aria-label={words.title}
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={current && `${id}-${current.id}`}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          dir="auto"
          value={text}
          placeholder={onAsk ? words.placeholderAsk : words.placeholder}
          onChange={(event) => {
            onText(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="min-h-14 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground"
        />
        <Dialog.Close className="focus-ring min-h-9 cursor-pointer rounded-md px-2 text-sm text-muted-foreground hover:text-foreground max-lg:min-h-11">
          {t.agent.close}
        </Dialog.Close>
      </div>
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={words.results}
        data-scrolls
        className="min-h-0 flex-1 overflow-y-auto p-2"
      >
        {found.map((group, index) => (
          <div key={group.title} role="group" aria-labelledby={`${id}-group-${index}`}>
            <p
              id={`${id}-group-${index}`}
              className="px-2.5 pt-2.5 pb-1 text-xs font-medium text-muted-foreground"
            >
              {group.title}
            </p>
            {group.commands.map((command) => {
              const { icon: Icon } = command;
              const isCurrent = command === current;
              return (
                <div
                  key={command.id}
                  id={`${id}-${command.id}`}
                  role="option"
                  aria-selected={isCurrent}
                  className={cn(
                    "flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 max-lg:min-h-12",
                    isCurrent && "bg-accent",
                  )}
                  onPointerMove={() => setActive(all.indexOf(command))}
                  onClick={() => run(command)}
                >
                  <Icon
                    aria-hidden
                    className={cn(
                      "h-4.5 w-4.5 shrink-0",
                      isCurrent ? "text-foreground" : "text-muted-foreground",
                    )}
                  />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <bdi>{command.title}</bdi>
                  </span>
                  {command.note && (
                    <span className="min-w-0 max-w-[45%] truncate text-sm text-muted-foreground">
                      <bdi>{command.note}</bdi>
                    </span>
                  )}
                  {isCurrent && (
                    <ArrowRight
                      aria-hidden
                      className="size-4 shrink-0 text-primary rtl:-scale-x-100"
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {all.length === 0 && (
        <p role="status" className="px-5 pb-6 text-muted-foreground">
          {words.nothing}
        </p>
      )}
      <p
        aria-hidden
        className="flex shrink-0 items-center gap-4 border-t bg-subtle px-4 py-2.5 text-xs text-muted-foreground max-lg:hidden"
      >
        {(
          [
            ["↑ ↓", words.keys.choose],
            ["Enter", words.keys.open],
            ["Esc", words.keys.close],
          ] as const
        ).map(([key, what]) => (
          <span key={key} className="flex items-center gap-1.5">
            <Kbd>{key}</Kbd>
            {what}
          </span>
        ))}
      </p>
    </>
  );
}

function useCommands(): Group[] {
  const { t, locale } = useI18n();
  const words = t.shell.commands;
  const navigate = useNavigate();
  const { permissions, demo, user } = useMe();
  const language = useLanguage();
  const theme = useTheme();
  const signOut = useSignOut();
  const views = useQuery(savedViewsQuery).data?.views ?? [];
  const { datasets = [], canImport = false } = useQuery(datasetsQuery).data ?? {};

  const page = (to: string, icon: LucideIcon, title: string, note?: string): Command => ({
    id: to.replaceAll("/", "-"),
    icon,
    title,
    note,
    run: () => void navigate(to),
  });
  const data = (isWanted: (dataset: DatasetSummary) => boolean) =>
    datasets.filter(isWanted).map((one) => page(`/data/${one.id}`, datasetSign(one), one.title));
  const [nextLocale, nextName] =
    locale === "en" ? (["ar", "العربية"] as const) : (["en", "English"] as const);
  const isDark = theme.theme === "dark";

  return [
    {
      title: words.pages,
      commands: [
        page("/data", Table2, t.data.label),
        page("/memory", Brain, t.focus.memory.title),
        page("/settings", Settings, t.settings.title),
      ],
    },
    {
      title: t.data.home.more,
      commands: permissions.includes("orders.read")
        ? [page("/orders", ShoppingBag, t.orders.label), page("/tasks", ListChecks, t.tasks.label)]
        : [],
    },
    {
      title: t.data.home.kept,
      commands: views.map((view) =>
        page(`/data/views/${view.id}`, Bookmark, view.title, view.datasetTitle ?? undefined),
      ),
    },
    { title: t.data.home.mine, commands: data(({ mine }) => mine) },
    {
      title: t.data.home.shared,
      commands: data(({ mine, source }) => !mine && source === "import"),
    },
    { title: words.examples, commands: data(({ source }) => source === "example") },
    {
      title: words.actions,
      commands: [
        ...(canImport ? [page("/data/import", FileUp, t.data.import)] : []),
        {
          id: "language",
          icon: Languages,
          title: nextName,
          note: t.settings.language,
          run: () => language.choose(nextLocale),
        },
        {
          id: "theme",
          icon: isDark ? Sun : Moon,
          title: isDark ? t.theme.useLight : t.theme.useDark,
          run: theme.toggle,
        },
        {
          id: "sign-out",
          icon: LogOut,
          title: demo ? t.demo.end : t.session.signOut(user.name),
          run: () => signOut.mutate(),
        },
      ],
    },
  ];
}
