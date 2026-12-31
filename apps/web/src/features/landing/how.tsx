import type { Task } from "@myside/contracts";
import { ArrowRight, Check, Mic, RotateCcw, ShieldCheck } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { tasksToDataset } from "@/adapters/tasks";
import { Coverage } from "@/components/coverage";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { DataView } from "@/features/renderer/data-view";
import { defaultPlan, describePlan, resolvePlan } from "@/features/renderer/render-plan";
import { useI18n, type Locale } from "@/i18n/i18n";
import { REQUESTS } from "@/i18n/landing";
import { withViewTransition } from "@/lib/view-transition";
import { Photo } from "./photo";
import { useWords } from "./words";
import "./how.css";

const STEPS = ["say", "see", "keep", "remember"] as const;
type Step = (typeof STEPS)[number];
/** The two versions that a proposal is compared in. */
type Version = "now" | "requested";
/** What the person decided last. The agent answers it in the language that the page has now. */
type Decision = "cancelled" | "declined" | "remembered";

const CARDS = {
  component: "cards",
  fields: ["priority"],
  sort: { field: "priority", direction: "asc" },
};

/** One word after the other, as when somebody speaks. */
const WORD = 130;
const PAUSE = 900;

/**
 * Says the request once, when the bar is in full view and the page has come to rest. It ends where a person has to
 * decide, and it never starts for those who asked for less motion or have already pressed something.
 */
function useSaidOnce(bar: RefObject<HTMLElement | null>, words: number, onSaid: () => void) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const said = useRef(onSaid);
  const isOver = useRef(false);
  useEffect(() => {
    said.current = onSaid;
  });
  useEffect(() => {
    const element = bar.current;
    const isStill = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!element || isStill || !("IntersectionObserver" in window)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let movedAt = 0;
    const moved = () => {
      movedAt = performance.now();
    };
    const atRest = (then: () => void) => {
      if (isOver.current) return;
      if (performance.now() - movedAt > 250) then();
      else timer = setTimeout(() => atRest(then), 150);
    };
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || isOver.current) return;
        seen.disconnect();
        atRest(() => {
          setIsSpeaking(true);
          timer = setTimeout(() => atRest(() => said.current()), words * WORD + PAUSE);
        });
      },
      { threshold: 1 },
    );
    window.addEventListener("scroll", moved, { passive: true });
    seen.observe(element);
    return () => {
      clearTimeout(timer);
      seen.disconnect();
      window.removeEventListener("scroll", moved);
    };
  }, [bar, words]);
  return {
    isSpeaking,
    stop: () => {
      isOver.current = true;
      setIsSpeaking(false);
    },
  };
}

/**
 * While the example moves, the browser holds a picture of the page in front of the page, and a press would only reach
 * that. So a press ends the movement, and goes on to what it was meant for.
 */
function usePressesDuringMovement() {
  useEffect(() => {
    const page = document.documentElement;
    const end = ({ target }: Event) => {
      if (target === page) document.activeViewTransition?.skipTransition();
    };
    const passOn = ({ target, clientX, clientY }: MouseEvent) => {
      if (target !== page) return;
      const meant = document.elementFromPoint(clientX, clientY);
      meant?.closest<HTMLElement>("a, button, label, summary")?.click();
    };
    page.addEventListener("pointerdown", end);
    page.addEventListener("click", passOn);
    return () => {
      page.removeEventListener("pointerdown", end);
      page.removeEventListener("click", passOn);
    };
  }, []);
}

/** Request, proposal, preview and approval, with the product's own renderer and wording on made-up tasks. */
export function How() {
  const i18n = useI18n();
  const { t, locale, formatNumber } = i18n;
  const all = useWords();
  const words = all.how;
  const [step, setStep] = useState<Step>("say");
  const [version, setVersion] = useState<Version>("requested");
  const [language, setLanguage] = useState<Locale | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  // What looks the same before and after a change stays where it is, while the rest of the window changes.
  const [stays, setStays] = useState<"records" | "words">();
  const isNow = step === "say" || (step === "see" && version === "now");

  const bar = useRef<HTMLDivElement>(null);
  const wantsFocus = useRef(false);
  const spokenIn = language ?? locale;
  const request = REQUESTS[spokenIn];
  const parts = request.split(" ");
  const go = (next: Step, decided: Decision | null = null) =>
    withViewTransition(() => {
      setStays(isNow === (next === "say") ? "records" : undefined);
      setStep(next);
      setDecision(decided);
      setVersion("requested");
    });
  const { isSpeaking, stop } = useSaidOnce(bar, parts.length, () => go("see"));
  usePressesDuringMovement();
  /** What a person does in the bar. The button they pressed is gone afterwards, so the bar takes the focus. */
  const act = (next: Step, decided?: Decision) => {
    stop();
    wantsFocus.current = true;
    go(next, decided);
  };
  /** The steps lead to every part of the example as well, in any order. */
  const show = (next: Step) => {
    stop();
    go(next, next === "remember" ? "remembered" : null);
  };
  useEffect(() => {
    if (!wantsFocus.current) return;
    wantsFocus.current = false;
    bar.current?.focus({ preventScroll: true });
  }, [step]);

  const tasks = words.tasks.map((task, index): Task => ({ id: `how-${String(index)}`, ...task }));
  const dataset = tasksToDataset(tasks, i18n);
  const views = {
    now: { plan: defaultPlan(dataset), problem: null },
    requested: resolvePlan(CARDS, dataset),
  };
  const shown = views[isNow ? "now" : "requested"];
  const nameOf = (one: Version) => describePlan(views[one].plan, dataset, t);
  const count = tasks.length;
  const urgent = tasks.filter(({ priority }) => priority === "urgent").length;
  const said = <bdi lang={spokenIn}>{request}</bdi>;
  const answers: Record<Decision, string> = {
    cancelled: words.cancelled,
    declined: t.memory.declined,
    remembered: t.memory.remembered,
  };
  const answer = decision && answers[decision];

  return (
    <section id="how" data-chapter data-tone="paper" aria-labelledby="how-title" className="how">
      <div className="how-head">
        <h2 id="how-title" className="t-title lines rise-in">
          {words.title.map((line) => (
            <span key={line} className="rise">
              <span>{line}</span>
            </span>
          ))}
        </h2>
        <p className="t-lead">{words.intro}</p>
      </div>

      <figure data-chapter data-tone="night" data-within="how" className="how-stage">
        <div className="how-photo grain">
          <Photo name="slats" width={1600} height={1600} />
        </div>
        <div className="how-window" data-step={step} data-stays={stays}>
          {step === "see" ? (
            <div className="how-proposal">
              <p className="how-request" style={{ viewTransitionName: "how-request" }}>
                {said}
              </p>
              <Versions
                legend={t.proposal.versions}
                chosen={version}
                names={{ now: t.proposal.stages.now, requested: t.proposal.stages.requested }}
                describe={nameOf}
                onChoose={(next) => {
                  stop();
                  withViewTransition(() => {
                    setStays("words");
                    setVersion(next);
                  });
                }}
              >
                <Coverage simulation={{ unit: "tasks", total: count, shown: count, hidden: [] }} />
              </Versions>
              <div className="how-safe">
                <Notice tone="safe" icon={ShieldCheck} title={t.proposal.safeTitle}>
                  <p>{t.proposal.ordersUnchanged}</p>
                </Notice>
              </div>
            </div>
          ) : (
            <div className="how-now">
              <h3>{t.tasks.label}</h3>
              <p>{step === "say" ? `${t.proposal.stages.now}: ${nameOf("now")}` : words.kept}</p>
              <p className="how-count">
                {t.tasks.brief(t.units.tasks(count, formatNumber), formatNumber(urgent))}
              </p>
            </div>
          )}
          <div className="how-view @container">
            <DataView dataset={dataset} resolved={shown} />
          </div>
        </div>

        <div
          ref={bar}
          role="group"
          aria-label={words.agent}
          tabIndex={-1}
          className="how-bar"
          data-speaking={isSpeaking && step === "say"}
        >
          {step === "say" && (
            <>
              <Said more={answer ?? words.either} icon={answer ? undefined : <Mic aria-hidden />}>
                <span className="sr-only">{said}</span>
                <bdi
                  aria-hidden
                  lang={spokenIn}
                  className="how-words"
                  style={{ viewTransitionName: "how-request" }}
                >
                  {parts.map((word, index) => (
                    <span
                      key={`${spokenIn}-${String(index)}`}
                      style={{ animationDelay: `${String(index * WORD)}ms` }}
                    >
                      {word}{" "}
                    </span>
                  ))}
                </bdi>
              </Said>
              <div role="group" aria-label={words.languages} className="how-languages">
                {(["en", "ar"] as const).map((one) => (
                  <button
                    key={one}
                    type="button"
                    lang={one}
                    aria-pressed={one === spokenIn}
                    onClick={() => {
                      stop();
                      setLanguage(one);
                    }}
                  >
                    {{ en: "English", ar: "العربية" }[one]}
                  </button>
                ))}
              </div>
              <Way onClick={() => act("see")} icon={<ArrowRight className="rtl:-scale-x-100" />}>
                {t.agent.send}
              </Way>
            </>
          )}
          {step === "see" && (
            <>
              <Said more={words.steps.keep.title}>{t.proposal.note}</Said>
              <button type="button" onClick={() => act("say", "cancelled")}>
                {t.proposal.cancel}
              </button>
              <Way onClick={() => act("keep")} icon={<Check />}>
                {t.proposal.keep}
              </Way>
            </>
          )}
          {step === "keep" && (
            <>
              <Said
                more={`${t.memory.prefers(nameOf("requested"))}. ${t.memory.inWorkspace(t.tasks.label)}.`}
              >
                {t.memory.ask}
              </Said>
              <button type="button" onClick={() => act("remember", "declined")}>
                {t.memory.notNow}
              </button>
              <Way onClick={() => act("remember", "remembered")} icon={<Check />}>
                {t.memory.remember}
              </Way>
            </>
          )}
          {step === "remember" && (
            <>
              <Said more={decision === "remembered" ? words.remembered : words.kept}>{answer}</Said>
              <Way onClick={() => act("say")} icon={<RotateCcw />}>
                {words.restart}
              </Way>
            </>
          )}
        </div>
        <figcaption className="how-caption">
          <Badge>{all.example}</Badge> {words.caption}
        </figcaption>
      </figure>

      <ol
        data-chapter
        data-tone="paper"
        data-within="how"
        className="how-steps"
        style={{ "--step": STEPS.indexOf(step) } as React.CSSProperties}
      >
        {STEPS.map((one) => (
          <li key={one}>
            <h3>
              <button
                type="button"
                aria-current={one === step ? "step" : undefined}
                onClick={() => show(one)}
              >
                {words.steps[one].title}
              </button>
            </h3>
            <p>{words.steps[one].text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What the bar says now. The orange point is the reader, whose turn it is. */
function Said({ children, more, icon }: { children: ReactNode; more: string; icon?: ReactNode }) {
  return (
    <div className="how-said" aria-live="polite">
      <p>{children}</p>
      <p>
        {icon}
        {more}
      </p>
    </div>
  );
}

function Way(props: { children: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="go go-small" onClick={props.onClick}>
      <span className="go-label">{props.children}</span>
      <span aria-hidden className="go-point">
        {props.icon}
      </span>
    </button>
  );
}

interface VersionsProps {
  legend: string;
  chosen: Version;
  names: Record<Version, string>;
  describe: (version: Version) => string;
  onChoose: (version: Version) => void;
  /** How much of the work both of them show. */
  children: ReactNode;
}

function Versions({ legend, chosen, names, describe, onChoose, children }: VersionsProps) {
  const name = useId();
  // The choice shows at once, while the records are still moving to where it puts them.
  const [picked, setPicked] = useState(chosen);
  return (
    <fieldset className="how-versions">
      <legend className="sr-only">{legend}</legend>
      {(["now", "requested"] as const).map((one) => (
        <label key={one}>
          <input
            type="radio"
            name={name}
            checked={one === picked}
            onChange={() => {
              setPicked(one);
              onChoose(one);
            }}
          />
          <span>
            <strong>{names[one]}</strong>
            <span>{describe(one)}</span>
            {children}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
