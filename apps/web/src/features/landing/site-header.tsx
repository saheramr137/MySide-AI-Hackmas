import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useI18n } from "@/i18n/i18n";
import { BrandMark, Wordmark } from "@/components/brand";
import { LanguageSwitch, ThemeSwitch, type ThemeChoice } from "./controls";
import type { VisitorDemo } from "./open-workspace";
import { useWords } from "./words";
import { WorkspaceWay } from "./workspace-way";

/** The light that a chapter stands in. The header takes it over while the chapter is under it. */
export type Tone = "night" | "paper" | "rose";

interface Chapter {
  tone: Tone;
  id: string;
  /** Where the reader is within it, if that part has a name of its own. */
  part: string;
}

/**
 * What is under the header now. Chapters say so themselves: `data-tone`, and an `id` or the one they are `data-within`.
 * Most of them come a moment after the header, so it looks for them again when the page `isWhole`.
 */
function useChapter(isWhole: boolean) {
  const [chapter, setChapter] = useState<Chapter>({ tone: "night", id: "", part: "" });
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const all = [...document.querySelectorAll<HTMLElement>("[data-tone][data-chapter]")];
    const under = new Set<Element>();
    // A line just under the middle of the header.
    const chapters = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (isIntersecting) under.add(target);
          else under.delete(target);
        }
        // A part of a chapter comes after the chapter. When it has gone by, the chapter itself counts again.
        const last = all.findLast((one) => under.has(one));
        if (!last) return;
        const { tone = "paper", within = last.id } = last.dataset;
        setChapter({ tone: tone as Tone, id: within, part: last.id || within });
      },
      { rootMargin: "-40px 0px -94% 0px" },
    );
    all.forEach((one) => chapters.observe(one));
    return () => chapters.disconnect();
  }, [isWhole]);
  return chapter;
}

/** Whether a part of the opening is still below the header. As soon as it goes under it, it isn't any more. */
function useIsBelow(selector: string) {
  const [isBelow, setIsBelow] = useState(true);
  useEffect(() => {
    const part = document.querySelector(selector);
    if (!part || !("IntersectionObserver" in window)) return;
    // From the lower edge of the header down to the end of the page, so that a long jump counts as well.
    const below = new IntersectionObserver(
      ([entry]) => setIsBelow((entry?.intersectionRatio ?? 1) > 0.98),
      { rootMargin: "-80px 0px 99999px 0px", threshold: [0, 0.99] },
    );
    below.observe(part);
    return () => below.disconnect();
  }, [selector]);
  return isBelow;
}

interface SiteHeaderProps {
  demo: VisitorDemo | null;
  theme: ThemeChoice;
  /** All chapters are there. */
  isWhole: boolean;
}

export function SiteHeader({ demo, theme, isWhole }: SiteHeaderProps) {
  const { t } = useI18n();
  const words = useWords();
  const { tone, id, part } = useChapter(isWhole);
  const isTop = useIsBelow("#top-title");
  const isWayBelow = useIsBelow(".opening-ways");
  const menu = useRef<HTMLDialogElement>(null);
  const links = [
    ["#how", words.nav.how],
    ["#roles", words.nav.roles],
    ["#safety", words.nav.safety],
    ["#pilot", words.nav.pilot],
  ] as const;
  const allLinks = [...links, ["#questions", words.nav.questions] as const];

  return (
    <>
      <header className="site-header" data-tone={tone} data-top={isTop} data-way={!isWayBelow}>
        <div className="site-header-row">
          <a href="#top" className="brand" aria-label={words.nav.home}>
            <BrandMark />
            <Wordmark />
          </a>
          <nav aria-label={words.nav.label} className="site-nav only-wide">
            {links.map(([href, name]) => (
              <a key={href} href={href} aria-current={href === `#${id}` ? "true" : undefined}>
                <span>{name}</span>
              </a>
            ))}
          </nav>
          <div className="site-tools">
            <span className="only-wide">
              <LanguageSwitch />
              <ThemeSwitch choice={theme} />
              {demo && (
                <Link to="/data" className="plain">
                  {t.landing.signIn}
                </Link>
              )}
            </span>
            <WorkspaceWay demo={demo} small />
            <button
              type="button"
              className="plain only-narrow"
              aria-label={words.nav.menu}
              aria-haspopup="dialog"
              onClick={() => menu.current?.showModal()}
            >
              <Menu aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <dialog
        ref={menu}
        className="site-menu"
        aria-label={words.nav.menu}
        // Leaving through a link closes it as well.
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a, .site-menu-close")) menu.current?.close();
        }}
      >
        <div className="site-header-row">
          <span className="brand" data-tone="night">
            <BrandMark />
            <Wordmark />
          </span>
          <button
            type="button"
            className="plain site-menu-close size-11"
            aria-label={words.nav.close}
          >
            <X aria-hidden />
          </button>
        </div>
        <nav aria-label={words.nav.label}>
          {allLinks.map(([href, name]) => (
            <a key={href} href={href} aria-current={href === `#${part}` ? "true" : undefined}>
              <span>{name}</span>
            </a>
          ))}
        </nav>
        <div className="site-menu-foot">
          <WorkspaceWay demo={demo} />
          <div>
            <LanguageSwitch withIcon />
            <ThemeSwitch choice={theme} named />
            {demo && (
              <Link to="/data" className="plain">
                {t.landing.signIn}
              </Link>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
