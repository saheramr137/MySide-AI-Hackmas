import type { FileChange, FocusMeasure, Phrase, WatchState } from "@myside/contracts";
import { percent } from "../dataset-api/answer-words.js";
import type { Span } from "../datasets/calendar.js";
import { divide, subtract, toDecimal, toText } from "../datasets/decimal.js";
import type { Figure, Result } from "../datasets/result.js";
import {
  absolute,
  amountOf,
  during,
  figureOf,
  totalOf,
  type Desk,
  type StoredWatch,
} from "./desk.js";
import { amountIn, dateIn, unitOf } from "./measures.js";

/*
 * What a new file has changed about something that the person watches. It is looked at when they open the page, and nobody promises more. Both
 * numbers are calculated now, each from its own version and with the access of now, so nothing old is stored but the number of a version.
 */

export interface WatchNow {
  /** The version to compare with. Null while there is none, or while it is paused. */
  earlier: number | null;
  /** Until the person has seen this version. */
  isNew: boolean;
}
export function watchNow(watch: StoredWatch | undefined, version: number): WatchNow {
  if (watch?.state !== "on") return { earlier: null, isNew: false };
  return version > watch.checked
    ? { earlier: watch.checked, isNew: true }
    : { earlier: watch.before, isNew: false };
}
export const startWatch = (version: number, restarted = false): StoredWatch => ({
  ...{ state: "on", checked: version, before: null, restarted },
});
/** After the person has seen this version. Seeing it again changes nothing. */
export const seenWatch = (watch: StoredWatch, version: number): StoredWatch =>
  version > watch.checked
    ? { ...watch, checked: version, before: watch.checked, restarted: false }
    : watch;

export const toWatchState = (watch: StoredWatch | undefined): WatchState | null =>
  watch
    ? {
        state: watch.state,
        checkedVersion: watch.checked,
        earlierVersion: watch.before,
        isRestarted: watch.restarted,
      }
    : null;

const cannot = (earlierVersion: number, text: Phrase, isNew: boolean): FileChange => ({
  ...{ earlierVersion, text, isNew },
  earlier: null,
  change: null,
});

/** The same total in the earlier file, for the same days. */
export function fileChangeOf(
  desk: Desk,
  watch: StoredWatch | undefined,
  measure: FocusMeasure,
  span: Span,
  dateField: string | null | undefined,
  periodName: Phrase,
): FileChange | null {
  const { earlier: version, isNew } = watchNow(watch, desk.version);
  if (version === null) return null;
  const before = desk.earlier(version);
  const gone = cannot(
    version,
    {
      en: "Your earlier file can't be compared with this one, because the column, its unit or its days are not the same.",
      ar: "الملف السابق مش ممكن يتقارن بده، لأن العمود أو وحدته أو الأيام مختلفة.",
    },
    isNew,
  );
  if (!before) return gone;
  const date = dateIn(before.profile, dateField);
  if (!date || unitOf(before.profile, measure) !== unitOf(desk.profile, measure)) return gone;
  const now = totalOf(desk, measure, during(dateIn(desk.profile, dateField), span));
  const then = totalOf(before, measure, during(date, span));
  const [current, earlier] = [amountOf(now?.figure), amountOf(then?.figure)];
  if (!now || !then || !current) return gone;
  if (!earlier) {
    return cannot(
      version,
      {
        en: `Your earlier file had no amount for ${periodName.en}.`,
        ar: `الملف السابق مكانش فيه رقم لـ ${periodName.ar}.`,
      },
      isNew,
    );
  }
  const difference = subtract(current, earlier);
  const unit = unitOf(desk.profile, measure);
  const size = amountIn(toText(absolute(difference)), unit);
  const was = amountIn(toText(earlier), unit);
  const isSame = difference.units === 0n;
  const isMore = difference.units > 0n;
  const share =
    earlier.units > 0n
      ? divide({ units: difference.units * 100n, scale: difference.scale }, earlier)
      : null;
  const part = share && !isSame ? ` (${percent(toText(absolute(share.value)))})` : "";
  return {
    earlierVersion: version,
    earlier: figureOf(then.figure),
    change: { value: toText(difference), unit },
    text: isSame
      ? {
          en: `The same as in your earlier file: ${was.en}.`,
          ar: `زي الملف السابق بالظبط: ${was.ar}.`,
        }
      : {
          en: `${isMore ? "Up" : "Down"} ${size.en}${part} since your earlier file, which had ${was.en}.`,
          ar: `${isMore ? "أعلى" : "أقل"} بـ ${size.ar}${part} من الملف السابق، اللي كان فيه ${was.ar}.`,
        },
    isNew: isNew && !isSame,
  };
}

/** The same for an answer that the person watches: its one number, or how many of its lines are not the same any more. */
export function answerChangeOf(
  desk: Desk,
  watch: StoredWatch | undefined,
  draft: object,
  result: Result,
): { text: Phrase; fileChange: FileChange | null } {
  const only = onlyFigure(result);
  const text: Phrase = only
    ? amountIn(only.value ?? "0", only.unit)
    : {
        en: `${result.total} ${result.total === 1 ? "line" : "lines"}`,
        ar: `${result.total} سطور`,
      };
  const { earlier: version, isNew } = watchNow(watch, desk.version);
  if (version === null) return { text, fileChange: null };
  const then = desk.earlier(version)?.run(draft) ?? null;
  if (!then || then.kind !== result.kind) {
    return {
      text,
      fileChange: cannot(
        version,
        {
          en: "This can't be calculated from your earlier file, because its columns are not the same.",
          ar: "ده مش ممكن يتحسب من الملف السابق، لأن الأعمدة مختلفة.",
        },
        isNew,
      ),
    };
  }
  const was = onlyFigure(then);
  if (only && was && only.unit === was.unit) {
    const [current, earlier] = [toDecimal(only.value ?? ""), toDecimal(was.value ?? "")];
    if (current && earlier) {
      const change = subtract(current, earlier);
      const size = amountIn(toText(absolute(change)), only.unit);
      const before = amountIn(toText(earlier), only.unit);
      const isSame = change.units === 0n;
      const isMore = change.units > 0n;
      return {
        text,
        fileChange: {
          earlierVersion: version,
          earlier: figureOf(was),
          change: { value: toText(change), unit: only.unit },
          text: isSame
            ? { en: "The same as in your earlier file.", ar: "زي الملف السابق." }
            : {
                en: `${isMore ? "Up" : "Down"} ${size.en} since your earlier file, which had ${before.en}.`,
                ar: `${isMore ? "أعلى" : "أقل"} بـ ${size.ar} من الملف السابق، اللي كان فيه ${before.ar}.`,
              },
          isNew: isNew && !isSame,
        },
      };
    }
  }
  const [now, old] = [linesOf(result), linesOf(then)];
  const changed =
    now.filter((line) => !old.includes(line)).length +
    Math.max(0, old.filter((line) => !now.includes(line)).length - now.length);
  return {
    text,
    fileChange: cannot(
      version,
      changed === 0
        ? { en: "The same as in your earlier file.", ar: "زي الملف السابق." }
        : {
            en: `${changed} ${changed === 1 ? "line is" : "lines are"} different from your earlier file.`,
            ar: `${changed} سطور مختلفة عن الملف السابق.`,
          },
      isNew && changed > 0,
    ),
  };
}
function onlyFigure(result: Result): Figure | null {
  if (result.kind !== "summary" || result.groups.length !== 1 || result.total !== 1) return null;
  const figures = Object.values(result.groups[0]?.figures ?? {});
  const [figure] = figures;
  return figures.length === 1 && figure && "value" in figure && figure.value !== null
    ? figure
    : null;
}
const linesOf = (result: Result): string[] =>
  result.kind === "records"
    ? result.rows.map((row) => JSON.stringify(row))
    : result.groups.map(({ by, figures }) =>
        JSON.stringify([
          by,
          Object.values(figures).map((one) =>
            "value" in one ? one.value : [one.current.value, one.previous.value],
          ),
        ]),
      );
