import { useEffect, useEffectEvent, useRef } from "react";
import { NavigationType, useLocation, useNavigate, useNavigationType } from "react-router";
import {
  FocusViewSchema,
  type Baseline,
  type ExploreRequest,
  type FocusMeasure,
  type FocusView,
} from "@myside/contracts";
import { z } from "zod";
import { withViewTransition } from "@/lib/view-transition";

export type Subset = Extract<ExploreRequest, { view: "records" }>["subset"];

/** Another baseline, division or amount that they have chosen for now. */
export interface Wish {
  baseline?: Baseline;
  by?: string;
  measure?: FocusMeasure;
}

/** What stands on the page: a composition, or the overview that everybody gets. */
export type Shown = FocusView | "standard";

/** What somebody has opened in a composition. It stays with its entry of the history, so that Back finds it again. */
const PlaceStateSchema = z.object({
  place: z.object({
    /** Another amount that they try. */
    whatIf: z.string().nullable().optional(),
    /** Which goal or rule, if there are several. */
    itemId: z.string().optional(),
    subset: z.unknown().optional(),
    /** What a comparison or a timeline was changed to. */
    wish: z.unknown().optional(),
    /** The composition that they have come from. */
    from: z.string().optional(),
  }),
});
export interface PlaceState {
  whatIf?: string | null | undefined;
  itemId?: string | undefined;
  subset?: Subset | undefined;
  wish?: Wish | undefined;
  from?: string | undefined;
}

const scroller = () => document.getElementById("content");
/** Where somebody was on the page, and with which control they left it. Kept while the page is open. */
const left = new Map<string, { top: number; control: string | null }>();

/**
 * The composition that is open. The address says which, so Back, a reload and a link all lead to it. Without one, the page shows what it has chosen
 * for this person.
 */
export function usePlace() {
  const { search, key, pathname, ...location } = useLocation();
  const state: unknown = location.state;
  const navigate = useNavigate();
  const address = new URLSearchParams(search);
  const said = address.get("view");
  /** The situation that the page follows. It stays while somebody looks around in it, and ends when they say so. */
  const now = address.get("now");
  const view: Shown | null =
    FocusViewSchema.safeParse(said).data ?? (said === "standard" ? "standard" : null);
  const place = (PlaceStateSchema.safeParse(state).data?.place ?? {}) as PlaceState;

  /** Goes there as one movement. The place before stays in the history. */
  function open(next: Shown | null, more: PlaceState = {}, situation = now): void {
    const { activeElement } = document;
    left.set(key, {
      top: scroller()?.scrollTop ?? 0,
      control: activeElement?.closest("[data-control]")?.getAttribute("data-control") ?? null,
    });
    const wanted = new URLSearchParams({
      ...(next !== null && { view: next }),
      ...(situation !== null && { now: situation }),
    }).toString();
    withViewTransition(
      () =>
        void navigate(
          { pathname, search: wanted === "" ? "" : `?${wanted}` },
          { state: { place: more }, flushSync: true },
        ),
    );
  }
  /** Notes what somebody tries, in the same entry of the history. */
  function note(more: PlaceState): void {
    void navigate({ pathname, search }, { replace: true, state: { place: { ...place, ...more } } });
  }

  // Coming back leads to where one was. Going on leads to the beginning of what was opened.
  const before = useRef(key);
  const how = useNavigationType();
  const arrive = useEffectEvent(() => {
    // What is noted about the same place, such as an amount that is being typed, leads nowhere.
    if (how === NavigationType.Replace) return;
    const known = left.get(key);
    const top = scroller();
    if (known) {
      if (top) top.scrollTop = known.top;
      const control =
        known.control &&
        document.querySelector<HTMLElement>(`[data-control="${CSS.escape(known.control)}"]`);
      (control || document.getElementById("view-title"))?.focus({ preventScroll: true });
      return;
    }
    const title = document.getElementById("view-title");
    title?.scrollIntoView?.({ block: "nearest" });
    // Whoever has asked the agent for it goes on writing there.
    if (document.activeElement?.closest("aside, [role=dialog]")) return;
    title?.focus({ preventScroll: true });
  });
  useEffect(() => {
    if (before.current === key) return;
    // At once, and not with the focus: somebody can go back before the place that they opened has ever been drawn.
    before.current = key;
    // After what was opened is there, which can take one more drawing.
    const soon = requestAnimationFrame(() => arrive());
    return () => cancelAnimationFrame(soon);
  }, [key]);

  return { view, now, place, open, note, back: () => void navigate(-1) };
}
export type Place = ReturnType<typeof usePlace>;
