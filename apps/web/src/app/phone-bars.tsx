import {
  Brain,
  ListChecks,
  Search,
  Settings,
  ShoppingBag,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { NavLink } from "react-router";
import { BrandMark, Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/settings/use-preferences";
import { useI18n } from "@/i18n/i18n";
import { LanguageToggle } from "./language-toggle";

interface PhoneBarsProps {
  hasSharedRecords: boolean;
  onSearch: () => void;
}

/** On small screens the name goes away with the page, and the ways to other pages stay under the thumb. */
export function PhoneBars({ hasSharedRecords, onSearch }: PhoneBarsProps) {
  const { t } = useI18n();
  const language = useLanguage();
  return (
    <>
      <div className="flex min-h-14 items-center justify-between gap-2 ps-4 pe-1.5">
        <p className="flex items-center gap-2">
          <BrandMark className="h-6.5" />
          <Wordmark className="mt-1 h-4" />
          <span className="sr-only">MySide AI</span>
        </p>
        <div className="flex items-center">
          <LanguageToggle onChoose={language.choose} />
          <Button
            variant="ghost"
            size="icon"
            aria-haspopup="dialog"
            aria-label={t.shell.search}
            onClick={onSearch}
          >
            <Search aria-hidden className="size-5!" />
          </Button>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 flex h-(--bar) border-t bg-card pb-[env(safe-area-inset-bottom)]">
        <nav aria-label={t.nav.label} className={hasSharedRecords ? "flex flex-4" : "flex flex-2"}>
          <Tab to="/data" icon={Table2}>
            {t.data.label}
          </Tab>
          {hasSharedRecords && (
            <div role="group" aria-label={t.data.home.more} className="my-2 flex flex-2 border-x">
              <Tab to="/orders" icon={ShoppingBag}>
                {t.orders.label}
              </Tab>
              <Tab to="/tasks" icon={ListChecks}>
                {t.tasks.label}
              </Tab>
            </div>
          )}
          <Tab to="/memory" icon={Brain}>
            {t.focus.memory.short}
          </Tab>
        </nav>
        <Tab to="/settings" icon={Settings}>
          {t.settings.title}
        </Tab>
      </div>
    </>
  );
}

function Tab({ to, icon: Icon, children }: { to: string; icon: LucideIcon; children: string }) {
  return (
    <NavLink
      to={to}
      className="group focus-ring relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-xs font-medium text-muted-foreground -outline-offset-2! aria-[current=page]:text-foreground"
    >
      <span
        aria-hidden
        className="absolute top-1 hidden size-1.5 rounded-full bg-you group-aria-[current=page]:block"
      />
      <Icon aria-hidden className="mt-1 size-5 shrink-0" />
      <span className="max-w-full truncate px-0.5">{children}</span>
    </NavLink>
  );
}
