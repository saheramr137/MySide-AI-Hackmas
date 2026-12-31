import { Photo } from "./photo";
import { useWords } from "./words";
import "./portrait.css";

/** A pause between two examples: one face, and three lines that are true of whoever reads them. */
export function Portrait() {
  const { lines, text } = useWords().portrait;
  return (
    <section
      id="yours"
      data-chapter
      data-tone="rose"
      aria-labelledby="yours-title"
      className="portrait grain"
    >
      <div className="portrait-photo">
        <Photo name="glasses" width={1800} height={1271} sizes="(max-width: 48rem) 130vw, 84vw" />
      </div>
      <h2 id="yours-title" className="t-title lines rise-in">
        {lines.map((line) => (
          <span key={line} className="rise">
            <span>{line}</span>
          </span>
        ))}
      </h2>
      <p className="t-lead">{text}</p>
    </section>
  );
}
