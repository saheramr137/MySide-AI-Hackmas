import { useEffect, useState } from "react";
import type { Role } from "@/i18n/landing";
import { ROLES } from "@/i18n/landing";
import { FIRST_PICTURE } from "./first-picture";
import type { VisitorDemo } from "./open-workspace";
import { lightStyle, nameStyle, SCENE, SHADOWS, YOU } from "./opening-scene";
import { picture } from "./photo";
import { useWords } from "./words";
import { WorkspaceWay } from "./workspace-way";
import "./opening.css";

const ORDER = Object.keys(SHADOWS) as Role[];
/** How long the light passes over everybody before it stops at the reader. */
const PASSING = 2400;

/** The lights are only wanted once the picture itself is there. */
function useLights(isPictureThere: boolean): "false" | "passing" | "true" {
  const [lights, setLights] = useState<"false" | "passing" | "true">("false");
  useEffect(() => {
    if (!isPictureThere) return;
    let isShown = true;
    let end: ReturnType<typeof setTimeout> | undefined;
    const image = new Image();
    image.src = picture("queue-lights");
    void image
      .decode()
      .then(() => {
        if (!isShown) return;
        const isAway = window.scrollY > window.innerHeight / 3;
        setLights(isAway ? "true" : "passing");
        end = setTimeout(() => setLights("true"), PASSING);
      })
      .catch(() => undefined);
    return () => {
      isShown = false;
      clearTimeout(end);
    };
  }, [isPictureThere]);
  return lights;
}

interface OpeningProps {
  demo: VisitorDemo | null;
  /** Somebody else's side of the page. */
  onChoose: (role: Role) => void;
  /** The picture is there. */
  onPicture: () => void;
}

/**
 * A line of people seen from above, each with a shadow of their own. The light is on the reader. It can be moved to anyone
 * else, and choosing them goes on to what they see.
 */
export function Opening({ demo, onChoose, onPicture }: OpeningProps) {
  const words = useWords();
  const [isPictureThere, setIsPictureThere] = useState(false);
  const ready = useLights(isPictureThere);
  const [lit, setLit] = useState<Role | null>(null);
  const lights = lit && ready === "passing" ? "true" : ready;
  const isYou = lit === null;

  return (
    <section
      id="top"
      data-chapter
      data-tone="night"
      aria-labelledby="top-title"
      className="opening"
    >
      <div className="opening-stage">
        <div className="opening-view grain">
          <div className="scene" data-lights={lights}>
            <picture>
              <source
                media={FIRST_PICTURE.tall}
                srcSet={picture("queue-phone")}
                width={860}
                height={1739}
              />
              <img
                src={picture("queue-1500")}
                srcSet={`${picture("queue-1500")} 1500w, ${picture("queue-2200")} 2200w`}
                sizes={FIRST_PICTURE.sizes}
                width={SCENE.width}
                height={SCENE.height}
                alt=""
                fetchPriority="high"
                onLoad={() => {
                  setIsPictureThere(true);
                  onPicture();
                }}
              />
            </picture>
            <span className="light unlit" data-on={!isYou} style={lightStyle(YOU)} />
            {ORDER.map((role, turn) => (
              <span
                key={role}
                className="light"
                data-on={lit === role}
                style={{ ...lightStyle(SHADOWS[role]), "--turn": turn } as React.CSSProperties}
              />
            ))}
            <span className="shadow-name" data-on={isYou} style={nameStyle(YOU)}>
              {words.opening.you}
            </span>
            <nav aria-label={words.opening.stand}>
              {ROLES.map((role) => (
                <a
                  key={role}
                  href="#roles"
                  className="shadow-name"
                  data-of={role}
                  data-on={lit === role}
                  style={
                    {
                      ...nameStyle(SHADOWS[role]),
                      "--turn": ORDER.indexOf(role),
                    } as React.CSSProperties
                  }
                  onPointerEnter={() => setLit(role)}
                  onPointerLeave={() => setLit(null)}
                  onFocus={() => setLit(role)}
                  onBlur={() => setLit(null)}
                  onClick={() => onChoose(role)}
                >
                  <span>{words.opening.shadows[role]}</span>
                </a>
              ))}
            </nav>
          </div>
        </div>
        <div className="opening-copy">
          <h1 id="top-title" className="opening-title t-giant lines">
            {words.opening.title.map((line) => (
              <span key={line} className="rise">
                <span>{line}</span>
              </span>
            ))}
          </h1>
          <p className="t-lead">{words.opening.intro}</p>
          <div className="opening-ways">
            <WorkspaceWay demo={demo} />
            <a href="#how" className="aside">
              <span>{words.opening.how}</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
