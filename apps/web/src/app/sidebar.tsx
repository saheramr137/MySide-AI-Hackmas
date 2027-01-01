import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Bookmark,
  Brain,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShoppingBag,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { useId } from "react";
import { NavLink, useLocation } from "react-router";
import { BrandMark, Wordmark } from "@/components/brand";
import { Initial } from "@/components/initial";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { datasetsQuery, savedViewsQuery } from "@/features/datasets/queries";
import { useMe } from "@/features/session/session";
import { useLanguage } from "@/features/settings/use-preferences";
import { useDeviceChoice } from "@/hooks/use-device-choice";
import { useMedia } from "@/hooks/use-media";
import { useI18n } from "@/i18n/i18n";
import { SHORTCUT } from "./command-menu";
import { LanguageToggle } from "./language-toggle";
import { SignOutButton } from "./sign-out-button";
import { ThemeToggle } from "./theme-toggle";

interface SidebarProps {
  hasSharedRecords: boolean;
  onSearch: () => void;
}

/** Where a person can go, their own things first at hand, and their account at its foot. Between 1024 and 1360 px it has only signs. */
export function Sidebar({ hasSharedRecords, onSearch }: SidebarProps) {
  const { t } = useI18n();
  const hasRoom = useMedia("(min-width: 85rem)");
  const [isSmall, setIsSmall] = useDeviceChoice("myside-sidebar-small");
  const isOpen = hasRoom && !isSmall;
  const own = useOwnThings();
  const { pathname } = useLocation();
  // The orange point stands at the closest name of the place where the person is.
  const isInList = isOpen && own.some(({ items }) => items.some(({ to }) => to === pathname));

  return (
    <div className={cn("flex h-full flex-col py-3", isOpen ? "w-61 px-3" : "w-17 px-2.5")}>
      <div
        className={cn("flex min-h-11 items-center", isOpen ? "justify-between ps-2.5" : "flex-col")}
      >
        <p className="flex items-center gap-2.5 py-1.5">
          <BrandMark className="h-7" />
          {isOpen && <Wordmark className="mt-1 h-4.5" />}
          <span className="sr-only">MySide AI</span>
        </p>
        {hasRoom && (
          <Button
            variant="ghost"
            size="icon"
            className="rounded-md text-muted-foreground"
            aria-label={isOpen ? t.shell.smaller : t.shell.larger}
            title={isOpen ? t.shell.smaller : t.shell.larger}
            onClick={() => setIsSmall(isOpen)}
          >
            {isOpen ? (
              <PanelLeftClose aria-hidden className="rtl:-scale-x-100" />
            ) : (
              <PanelLeftOpen aria-hidden className="rtl:-scale-x-100" />
            )}
          </Button>
        )}
      </div>
      <button
        type="button"
        aria-haspopup="dialog"
        title={isOpen ? undefined : t.shell.search}
        className={cn(
          "focus-ring mt-3 flex h-9 cursor-pointer items-center gap-2.5 rounded-md border bg-card/70 text-sm text-muted-foreground transition-colors hover:border-input hover:bg-card",
          isOpen ? "ps-2.5 pe-1.5" : "justify-center",
        )}
        onClick={onSearch}
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className={isOpen ? "flex-1 text-start" : "sr-only"}>{t.shell.search}</span>
        {isOpen && <Kbd>{SHORTCUT}</Kbd>}
      </button>
      <nav aria-label={t.nav.label} className="mt-4 flex flex-col gap-0.5">
        <Place to="/data" icon={Table2} isOpen={isOpen} isPointed={!isInList}>
          {t.data.label}
        </Place>
        <Place to="/memory" icon={Brain} isOpen={isOpen}>
          {t.focus.memory.linkNone}
        </Place>
        {/* What belongs to everybody stands apart from what belongs to one person. */}
        {hasSharedRecords && (
          <div
            role="group"
            aria-label={t.data.home.more}
            className={cn("mt-4 flex flex-col gap-0.5", !isOpen && "border-t pt-4")}
          >
            {isOpen && (
              <p aria-hidden className="mb-1 px-2.5 text-xs font-medium text-muted-foreground">
                {t.data.home.more}
              </p>
            )}
            <Place to="/orders" icon={ShoppingBag} isOpen={isOpen}>
              {t.orders.label}
            </Place>
            <Place to="/tasks" icon={ListChecks} isOpen={isOpen}>
              {t.tasks.label}
            </Place>
          </div>
        )}
      </nav>
      <div
        data-scrolls
        className="-mx-3 mt-5 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3"
      >
        {isOpen && own.map((group) => <OwnThings key={group.title} {...group} />)}
      </div>
      <Account isOpen={isOpen} />
    </div>
  );
}

interface PlaceProps {
  to: string;
  icon: LucideIcon;
  isOpen: boolean;
  isPointed?: boolean;
  /** Only this address, and not those below it. */
  end?: boolean;
  children: string;
}

function Place({ to, icon: Icon, isOpen, isPointed = true, end = false, children }: PlaceProps) {
  return (
    <NavLink
      to={to}
      end={end}
      title={isOpen ? undefined : children}
      className={cn(
        "group focus-ring relative flex min-h-9 items-center gap-2.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-raised",
        isOpen ? "py-1.5 ps-2.5 pe-3" : "justify-center",
      )}
    >
      <Icon aria-hidden className="size-4.5 shrink-0" />
      <span className={isOpen ? "min-w-0 flex-1 truncate" : "sr-only"}>
        <bdi>{children}</bdi>
      </span>
      {isPointed && (
        <span
          aria-hidden
          className={cn(
            "hidden size-1.5 shrink-0 rounded-full bg-you group-aria-[current=page]:block",
            !isOpen && "absolute end-1.5 top-1.5",
          )}
        />
      )}
    </NavLink>
  );
}

interface OwnGroup {
  title: string;
  icon: LucideIcon;
  items: { to: string; title: string }[];
}

/** What this person has kept or brought. What cannot be loaded is explained on the page about data. */
function useOwnThings(): OwnGroup[] {
  const { t } = useI18n();
  const views = useQuery(savedViewsQuery).data?.views ?? [];
  const datasets = useQuery(datasetsQuery).data?.datasets ?? [];
  const imported = (isMine: boolean) =>
    datasets
      .filter(({ source, mine }) => source === "import" && mine === isMine)
      .map(({ id, title }) => ({ to: `/data/${id}`, title }));
  const groups: OwnGroup[] = [
    {
      title: t.data.home.kept,
      icon: Bookmark,
      items: views.map(({ id, title }) => ({ to: `/data/views/${id}`, title })),
    },
    { title: t.data.home.mine, icon: Table2, items: imported(true) },
    { title: t.data.home.shared, icon: Table2, items: imported(false) },
  ];
  return groups.filter(({ items }) => items.length > 0);
}

function OwnThings({ title, icon, items }: OwnGroup) {
  const id = useId();
  return (
    <div>
      <p id={id} className="mb-1 px-2.5 text-xs font-medium text-muted-foreground">
        {title}
      </p>
      <ul aria-labelledby={id} className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.to}>
            <Place to={item.to} icon={icon} isOpen end>
              {item.title}
            </Place>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Account({ isOpen }: { isOpen: boolean }) {
  const { t } = useI18n();
  const { user, role } = useMe();
  const language = useLanguage();
  return (
    <div className="mt-3 flex flex-col gap-2 border-t pt-3">
      <div className={cn("flex items-center gap-2.5", isOpen ? "px-2" : "justify-center")}>
        <Initial name={user.name} />
        <p className={isOpen ? "min-w-0 leading-tight" : "sr-only"}>
          <span className="block truncate text-sm font-semibold">
            <bdi>{user.name}</bdi>
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {t.session.roles[role]}
          </span>
        </p>
      </div>
      <div className={cn("flex items-center gap-0.5", isOpen ? "flex-wrap" : "flex-col")}>
        <LanguageToggle isSmall={!isOpen} onChoose={language.choose} />
        <ThemeToggle />
        <Button asChild variant="ghost" size="icon" className="rounded-md">
          <NavLink
            to="/settings"
            aria-label={t.settings.title}
            title={t.settings.title}
            className="relative aria-[current=page]:bg-card aria-[current=page]:shadow-raised"
          >
            {({ isActive }) => (
              <>
                <Settings aria-hidden />
                {isActive && (
                  <span
                    aria-hidden
                    className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-you"
                  />
                )}
              </>
            )}
          </NavLink>
        </Button>
        <SignOutButton isSmall={!isOpen} />
      </div>
    </div>
  );
}
