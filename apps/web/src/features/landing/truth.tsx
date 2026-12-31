import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/i18n";
import { landingWords } from "@/i18n/landing";
import { Photo } from "./photo";
import { averageSalaries, candidates, STAGES, type Candidate } from "./role-data";
import { useWords } from "./words";
import "./truth.css";

const NAMES_OF_STAGES = { screening: "Screening", interview: "Interview", offer: "Offer" } as const;

/** The two people whose views are shown. */
type Viewer = "lead" | "interviewer";

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** Light that leaves the record as wide as it is and arrives at one place in a view. */
function beam(from: Box, to: Box, stage: Box): CSSProperties {
  const isBefore = to.left < from.left;
  const [start, end] = isBefore ? [from.left, to.right] : [from.right, to.left];
  const points = [
    [start, from.top + 20],
    [end, to.top],
    [end, to.bottom],
    [start, from.bottom - 20],
  ].map(([x = 0, y = 0]) => `${String(x - stage.left)}px ${String(y - stage.top)}px`);
  return { clipPath: `polygon(${points.join(", ")})` };
}

/** One record, and what two people see of it. Whichever is chosen is lit in both of their views. */
export function Truth() {
  const { locale, formatDay, formatNumber } = useI18n();
  const all = useWords();
  const words = all.truth;
  const name = useId();
  const [chosen, setChosen] = useState<Candidate>(candidates[5] ?? (candidates[0] as Candidate));
  // Where both views don't fit beside each other, they take turns in the same place.
  const [viewer, setViewer] = useState<Viewer>("lead");

  // The interviewer works in the other language of the product, so everything that MySide writes is in it.
  const other = locale === "en" ? "ar" : "en";
  const theirs = landingWords[other].truth;
  const theirDay = new Intl.DateTimeFormat(other === "ar" ? "ar-EG" : "en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

  const stage = useRef<HTMLDivElement>(null);
  const [beams, setBeams] = useState<readonly CSSProperties[]>([]);
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const [record, ...targets] = [".truth-record", ".truth-board label:has(:checked)", ".is-lit"]
        .map((one) => element.querySelector(one)?.getBoundingClientRect())
        .filter((one) => one !== undefined);
      if (!record) return;
      const around = element.getBoundingClientRect();
      setBeams(targets.map((target) => beam(record, target, around)));
    };
    measure();
    if (!("ResizeObserver" in window)) return;
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [chosen, locale]);

  const fields = [
    { label: words.team, value: chosen.team, lead: true, interviewer: true },
    {
      label: words.stage,
      value: NAMES_OF_STAGES[chosen.stage],
      lead: true,
      interviewer: true,
    },
    { label: words.applied, value: formatDay(chosen.applied), lead: true, interviewer: true },
    { label: words.phone, value: chosen.phone, lead: true, interviewer: false },
    { label: words.salary, value: null, lead: false, interviewer: false },
  ];
  const pick = (candidate: Candidate, of: Viewer) => (
    <input
      type="radio"
      name={`${name}-${of}`}
      className="sr-only"
      checked={candidate === chosen}
      onChange={() => setChosen(candidate)}
    />
  );
  const averages = averageSalaries();
  const most = Math.max(...averages.map(({ average }) => average));

  return (
    <section
      id="truth"
      data-chapter
      data-tone="night"
      aria-labelledby="truth-title"
      className="truth dark"
    >
      <div className="truth-photo grain">
        <Photo name="shadows" width={1600} height={1067} />
      </div>
      <div className="truth-head">
        <h2 id="truth-title" className="t-title lines rise-in">
          {words.title.map((line) => (
            <span key={line} className="rise">
              <span>{line}</span>
            </span>
          ))}
        </h2>
        <p className="t-lead">{words.intro}</p>
      </div>

      <figure>
        <fieldset className="truth-switch">
          <legend className="sr-only">{words.views}</legend>
          <div className="choices">
            {(["lead", "interviewer"] as const).map((one) => (
              <label key={one}>
                <input
                  type="radio"
                  name={`${name}-viewer`}
                  className="sr-only"
                  checked={one === viewer}
                  onChange={() => setViewer(one)}
                />
                {words[one].who}
              </label>
            ))}
          </div>
        </fieldset>
        <div ref={stage} className="truth-stage" data-viewer={viewer}>
          {beams.map((style, index) => (
            <span key={index} aria-hidden className="beam" style={style} />
          ))}

          <fieldset className="truth-lead">
            <legend>
              <strong>{words.lead.who}</strong>
              <span>{words.lead.view}</span>
              <span className="sr-only">{words.choose}</span>
            </legend>
            <div className="truth-board">
              {STAGES.map((one) => {
                const here = candidates.filter((candidate) => candidate.stage === one);
                return (
                  <div key={one}>
                    <h3>
                      <bdi>{NAMES_OF_STAGES[one]}</bdi> <span>{formatNumber(here.length)}</span>
                    </h3>
                    {here.map((candidate) => (
                      <label key={candidate.name}>
                        {pick(candidate, "lead")}
                        <bdi>{candidate.name}</bdi>
                        <bdi className="tabular-nums">{candidate.phone}</bdi>
                      </label>
                    ))}
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div className="truth-record" aria-live="polite">
            <p>{words.record}</p>
            <h3>
              <bdi>{chosen.name}</bdi>
            </h3>
            <dl>
              {fields.map(({ label, value, lead, interviewer }) => (
                <div key={label} data-lead={lead} data-interviewer={interviewer}>
                  <dt>{label}</dt>
                  <dd>
                    <span className="truth-value">
                      {value === null ? (
                        words.onlyAverages
                      ) : (
                        <bdi className="tabular-nums">{value}</bdi>
                      )}
                    </span>
                    <span className="sr-only">, </span>
                    <span className="truth-sees">
                      {interviewer ? words.sees.both : lead ? words.sees.lead : words.sees.nobody}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <p>{words.same}</p>
          </div>

          <fieldset className="truth-interviewer">
            <legend>
              <strong>{words.interviewer.who}</strong>
              <span>{words.interviewer.view}</span>
              <span className="sr-only">{words.choose}</span>
            </legend>
            <div lang={other} dir={other === "ar" ? "rtl" : "ltr"} className="truth-list">
              <p>
                <strong>{theirs.list.title}</strong> <span>{theirs.list.count}</span>
              </p>
              <ol>
                {candidates.map((candidate) => (
                  <li key={candidate.name} className={candidate === chosen ? "is-lit" : undefined}>
                    <label>
                      {pick(candidate, "interviewer")}
                      <bdi>{candidate.name}</bdi>
                      <bdi>{candidate.team}</bdi>
                      <bdi>{NAMES_OF_STAGES[candidate.stage]}</bdi>
                      <span className="tabular-nums">
                        {theirDay.format(Date.parse(candidate.applied))}
                      </span>
                    </label>
                  </li>
                ))}
              </ol>
            </div>
          </fieldset>
        </div>
        <figcaption className="truth-caption">
          <Badge>{all.example}</Badge> {words.choose}
        </figcaption>
      </figure>

      <div className="truth-notes">
        <div>
          <h3 className="t-statement">{words.salaries.title}</h3>
          <p>{words.salaries.text}</p>
          <dl className="truth-averages">
            {averages.map(({ team, average }) => (
              <div key={team}>
                <dt>
                  <bdi>{team}</bdi>
                </dt>
                <dd>
                  <span
                    aria-hidden
                    className="mark"
                    style={{ inlineSize: `${String((average / most) * 100)}%` }}
                  />
                  <span className="tabular-nums">{formatNumber(average)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className="t-statement">{words.hidden.title}</h3>
          <p>{words.hidden.text}</p>
          <dl className="truth-fields">
            {[
              { who: words.lead.who, sees: [words.candidate, words.phone] },
              { who: words.interviewer.who, sees: [words.candidate] },
            ].map(({ who, sees }) => (
              <div key={who}>
                <dt>{who}</dt>
                {[...sees, words.team, words.stage, words.applied].map((field) => (
                  <dd key={field}>{field}</dd>
                ))}
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
