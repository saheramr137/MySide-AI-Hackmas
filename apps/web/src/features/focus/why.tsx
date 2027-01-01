import type { Facts, FocusItem } from "@myside/contracts";
import { ChevronDown, Pencil, ShieldCheck } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { ChangeForm } from "./known";

interface WhyProps {
  facts: Facts;
  /** The dataset that it comes from. */
  source: string;
  /** The rule that it follows, if the person has one for it. */
  item?: FocusItem | undefined;
  /** More rows, such as both amounts of a comparison. */
  children?: ReactNode;
}

/** Where a result comes from, so that everybody can check it: the rule, the file, the period, what was left out, and the calculation. */
export function Why({ facts, source, item, children }: WhyProps) {
  const { t, locale, formatNumber } = useI18n();
  const words = t.focus.why;
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const [isChanging, setChanging] = useState(false);
  const { version, measure, unit, period, periodName, dateField, isComplete, comparedName } = facts;
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="link"
        size="inline"
        className="w-fit"
        aria-expanded={isOpen}
        aria-controls={id}
        data-control="why"
        onClick={() => setOpen(!isOpen)}
      >
        {words.title}
        <ChevronDown
          aria-hidden
          className={isOpen ? "rotate-180 transition-transform" : "transition-transform"}
        />
      </Button>
      <div id={id} hidden={!isOpen} className="animate-arrive motion-reduce:animate-none">
        <dl className="grid gap-x-6 gap-y-2.5 rounded-xl bg-subtle p-4 text-sm @lg:grid-cols-[auto_1fr] @lg:p-5">
          {item && (
            <Row name={words.rule}>
              <bdi>{item.text[locale]}</bdi>
              {!isChanging && (
                <Button
                  variant="link"
                  size="inline"
                  className="ms-2 align-baseline"
                  onClick={() => setChanging(true)}
                >
                  <Pencil aria-hidden />
                  {words.change}
                </Button>
              )}
            </Row>
          )}
          <Row name={words.source}>
            <bdi>{source}</bdi>. {words.version(formatNumber(version))}.
          </Row>
          <Row name={words.period}>
            <bdi>{periodName[locale]}</bdi>
            {dateField && <> {words.byDay(`\u2068${dateField}\u2069`)}</>}.{" "}
            {period && (isComplete ? words.complete : words.open)}
            {period && "."}
          </Row>
          {comparedName && (
            <Row name={words.compared}>
              <bdi>{comparedName[locale]}</bdi>
            </Row>
          )}
          <Row name={words.measure}>
            <bdi>{measure[locale]}</bdi>
            {unit && ` (${unit})`}
          </Row>
          {facts.filters.length > 0 && (
            <Row name={words.filters}>
              {facts.filters.map((filter) => (
                <bdi key={filter.en} className="block">
                  {filter[locale]}
                </bdi>
              ))}
            </Row>
          )}
          <Row name={words.records}>
            {words.used(formatNumber(facts.records.used), formatNumber(facts.records.considered))}
          </Row>
          <Row name={words.left}>
            {facts.excluded.length === 0
              ? words.nothing
              : facts.excluded.map((one) => (
                  <bdi key={one.en} className="block">
                    {one[locale]}
                  </bdi>
                ))}
          </Row>
          <Row name={words.calculation}>
            <bdi className="font-medium tabular-nums">{facts.calculation[locale]}</bdi>
          </Row>
          {children}
        </dl>
        {isChanging && item && (
          <div className="mt-3">
            <ChangeForm item={item} onDone={() => setChanging(false)} />
          </div>
        )}
        <p className="mt-3 flex flex-wrap items-start gap-x-2 gap-y-1 text-sm text-muted-foreground">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1 basis-56">{words.exact}</span>
          <Link
            to="/memory"
            className="focus-ring rounded-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {words.remembered}
          </Link>
        </p>
      </div>
    </div>
  );
}

export function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 text-pretty wrap-anywhere">{children}</dd>
    </div>
  );
}
