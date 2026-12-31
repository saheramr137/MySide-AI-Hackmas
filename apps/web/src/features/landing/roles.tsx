import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/i18n";
import { ROLES, type Role } from "@/i18n/landing";
import { Photo, picture } from "./photo";
import { ANSWERS } from "./role-answers";
import { PICTURES } from "./role-data";
import { useWords } from "./words";
import "./roles.css";

/** How wide each noun is, in its own letters, so that none of them is ever wider than its column. */
const WIDTHS: Record<"en" | "ar", Record<Role, number>> = {
  en: {
    ...{ accountant: 3.3, recruiter: 2.6, developer: 1.92, manager: 3.47 },
    ...{ marketer: 3.74, operations: 3.99, property: 2.43, owner: 3.68 },
  },
  ar: {
    ...{ accountant: 3.42, recruiter: 3.32, developer: 2.88, manager: 4.33 },
    ...{ marketer: 4.23, operations: 3.59, property: 3.67, owner: 3.54 },
  },
};

interface RolesProps {
  role: Role;
  onChoose: (role: Role) => void;
}

/** The same company through eight pairs of eyes. Choosing one opens their picture like a blind. */
export function Roles({ role, onChoose }: RolesProps) {
  const { locale } = useI18n();
  const all = useWords();
  const words = all.roles;
  const name = useId();
  const { thinks, noun, question, translation, benefit } = words.each[role];
  const Answer = ANSWERS[role];

  // The picture before stays under the new one until that has loaded and opened.
  const [pictures, setPictures] = useState<readonly Role[]>([role]);
  const [opened, setOpened] = useState<Role | null>(null);
  if (pictures.at(-1) !== role) {
    setPictures([...pictures.slice(-1), role]);
    setOpened(null);
  }

  return (
    <section
      id="roles"
      data-chapter
      data-tone="night"
      aria-labelledby="roles-title"
      className="roles blind dark"
    >
      <div className="roles-pictures grain">
        {pictures.map((one, index) => {
          const { focus, hasWriting, ...file } = PICTURES[one];
          const isNew = index > 0;
          return (
            <div
              key={one}
              className="photo"
              data-writing={hasWriting}
              data-opening={isNew ? opened === one : undefined}
              // Only the new one: the one before may still be loading, and would shut it again.
              onLoad={isNew ? () => setOpened(one) : undefined}
              onAnimationEnd={() => setPictures((now) => now.slice(-1))}
            >
              <Photo {...file} focus={focus} />
            </div>
          );
        })}
      </div>

      <h2 id="roles-title" className="roles-title t-statement">
        {words.title}
      </h2>
      <p className="roles-say" aria-live="polite">
        <span className="t-lead">{thinks}</span>{" "}
        <span
          key={role}
          className="roles-noun t-giant"
          style={{ "--letters": WIDTHS[locale][role] } as React.CSSProperties}
        >
          <span>{noun}</span>
        </span>
      </p>

      <fieldset className="roles-choose">
        <legend>{words.choose}</legend>
        <div className="choices">
          {ROLES.map((value) => (
            <label
              key={value}
              // By the time it is chosen, its picture is often there already.
              onPointerEnter={() => {
                new Image().src = picture(
                  `${PICTURES[value].name}-${String(PICTURES[value].width)}`,
                );
              }}
            >
              <input
                type="radio"
                name={name}
                checked={value === role}
                onChange={() => onChoose(value)}
                className="sr-only"
              />
              {words.each[value].name}
            </label>
          ))}
        </div>
      </fieldset>

      <figure className="roles-panel">
        <div key={role} className="roles-answer">
          <p className="roles-question">
            <span>
              {words.asks}
              <span className="sr-only">: </span>
            </span>
            <bdi lang={translation ? "ar" : undefined}>{question}</bdi>
          </p>
          {translation && <p className="roles-translation">{translation}</p>}
          <Answer />
          <p className="roles-benefit">{benefit}</p>
        </div>
        <figcaption>
          <Badge>{all.example}</Badge> {words.source}
        </figcaption>
      </figure>
    </section>
  );
}
