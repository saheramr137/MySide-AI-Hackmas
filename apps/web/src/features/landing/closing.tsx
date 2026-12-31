import { ArrowUp, ArrowUpRight } from "lucide-react";
import { Fragment, useEffect, useRef } from "react";
import { Link } from "react-router";
import { useI18n } from "@/i18n/i18n";
import { BASELINE, Wordmark } from "@/components/brand";
import { LanguageSwitch, ThemeSwitch, type ThemeChoice } from "./controls";
import type { VisitorDemo } from "./open-workspace";
import { Photo } from "./photo";
import { useWords } from "./words";
import { WorkspaceWay } from "./workspace-way";
import "./closing.css";

/** Where MySide can be followed. Only profiles that exist: another one is another line here. */
const PROFILES = [
  {
    name: "X",
    href: "https://x.com/MySideAI",
    icon: "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
  },
  {
    name: "Instagram",
    href: "https://www.instagram.com/mysideai/",
    // Two rounded squares and two circles, each inside of the other, and the point of the flash.
    icon: "M7 0h10a7 7 0 0 1 7 7v10a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V7a7 7 0 0 1 7-7Zm0 2.2A4.8 4.8 0 0 0 2.2 7v10A4.8 4.8 0 0 0 7 21.8h10a4.8 4.8 0 0 0 4.8-4.8V7A4.8 4.8 0 0 0 17 2.2ZM12 5.85a6.15 6.15 0 1 1 0 12.3 6.15 6.15 0 0 1 0-12.3Zm0 2.2a3.95 3.95 0 1 0 0 7.9 3.95 3.95 0 0 0 0-7.9Zm6.4-3.9a1.45 1.45 0 1 1 0 2.9 1.45 1.45 0 0 1 0-2.9Z",
  },
  {
    name: "GitHub",
    href: "https://github.com/saheramr137/MySide-AI-Hackmas",
    icon: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
  },
] as const;

const PHOTOGRAPHERS = [
  ...["Paul Dufour", "Nicholas Kwok", "Ayo Ogunseinde", "Matthew Ansley", "Alex Ronsdorf"],
  ...["Beth Tate", "Martino Pietropoli", "Steve Halama", "Markus Spiske", "Bram Naus"],
  ...["Marcos Paixão", "Mike Wilson", "Sam X", "Jadon Barnes"],
];

/** The last word: one person's light and shadow, and the promise. */
export function Closing({ demo }: { demo: VisitorDemo | null }) {
  const words = useWords().closing;
  return (
    <section
      id="start"
      data-chapter
      data-tone="night"
      aria-labelledby="start-title"
      className="closing blind dark"
    >
      <div className="closing-photo grain">
        <Photo name="figure" width={2000} height={1333} sizes="max(100vw, 140vw * 0.9)" />
      </div>
      <h2 id="start-title" className="t-giant lines rise-in">
        {words.lines.map((line) => (
          <span key={line} className="rise">
            <span>{line}</span>
          </span>
        ))}
      </h2>
      <p className="t-lead">{words.text}</p>
      <WorkspaceWay demo={demo} />
    </section>
  );
}

interface SiteFooterProps {
  demo: VisitorDemo | null;
  theme: ThemeChoice;
}

export function SiteFooter({ demo, theme }: SiteFooterProps) {
  const { t } = useI18n();
  const all = useWords();
  const words = all.closing;
  return (
    <footer data-chapter data-tone="night" className="site-footer dark">
      <div className="footer-ways">
        <nav aria-label={words.page}>
          <ul>
            {(
              [
                ["#how", all.nav.how],
                ["#roles", all.nav.roles],
                ["#safety", all.nav.safety],
                ["#pilot", all.nav.pilot],
                ["#questions", all.nav.questions],
              ] as const
            ).map(([href, name]) => (
              <li key={href}>
                <a href={href} className="t-statement">
                  <span>{name}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="footer-more">
          <div>
            <h3>{words.workspace}</h3>
            <Link to="/data" className="footer-way">
              {demo ? t.landing.signIn : all.open}
              <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
            </Link>
          </div>
          <div>
            <h3>{words.follow}</h3>
            <ul className="footer-profiles">
              {PROFILES.map(({ name, href, icon }) => (
                <li key={name}>
                  <a href={href} rel="me noreferrer" title={name} aria-label={words.on(name)}>
                    <svg viewBox="0 0 24 24" aria-hidden fill="currentColor" fillRule="evenodd">
                      <path d={icon} />
                    </svg>
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>{words.settings}</h3>
            <LanguageSwitch withIcon />
            <ThemeSwitch choice={theme} named />
          </div>
        </div>
      </div>

      <NameInLight />

      <div className="footer-last">
        <p>{words.status}</p>
        <p>
          {words.photographs}{" "}
          {PHOTOGRAPHERS.map((name, index) => (
            <Fragment key={name}>
              {index > 0 && all.comma}
              <bdi>{name}</bdi>
            </Fragment>
          ))}
          . {words.notCustomers}
        </p>
        <a href="#top" className="footer-way">
          {words.top}
          <ArrowUp aria-hidden />
        </a>
      </div>
    </footer>
  );
}

/**
 * The official lettering in front of a wall of light. Its shadow falls towards the reader and swings away from the light,
 * which follows the pointer. Without a pointer it moves with the page. It stands still for those who ask for that.
 */
function NameInLight() {
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scene.current;
    const canMove = "(hover: hover) and (prefers-reduced-motion: no-preference)";
    if (!element || !window.matchMedia?.(canMove).matches) return;
    let wanted = 0;
    let now = 0;
    let frame = 0;
    const step = () => {
      now += (wanted - now) * 0.08;
      const isThere = Math.abs(wanted - now) < 0.002;
      if (isThere) now = wanted;
      element.style.setProperty("--sun", now.toFixed(4));
      frame = isThere ? 0 : requestAnimationFrame(step);
    };
    const aim = (to: number) => {
      wanted = to;
      frame ||= requestAnimationFrame(step);
    };
    const move = ({ clientX }: PointerEvent) => {
      const { left, width } = element.getBoundingClientRect();
      aim(((clientX - left) / width) * 2 - 1);
    };
    const leave = () => aim(0);
    element.addEventListener("pointermove", move, { passive: true });
    element.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <div ref={scene} aria-hidden className="name-in-light grain">
      <Photo name="horizon" width={2000} height={1250} />
      <span className="name-glow" />
      <span className="name-floor">
        <span className="name-plane">
          <span className="name-swing">
            <Shade kind="near" />
            <Shade kind="far" />
          </span>
        </span>
      </span>
      <Wordmark className="name" />
    </div>
  );
}

/** The lettering folded down along the line it stands on. Sharp where it starts, and soft where it ends. */
function Shade({ kind }: { kind: "near" | "far" }) {
  return (
    <Wordmark
      className={`shade shade-${kind}`}
      viewBox={`0 0 1000 ${String(BASELINE)}`}
      preserveAspectRatio="none"
    />
  );
}
