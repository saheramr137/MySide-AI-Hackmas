import { Fragment } from "react";
import { useWords } from "./words";
import "./again.css";

/**
 * What everyone types before they get to ask, as the one message that it is. Beside the answer to it stand the four things
 * that nobody has to say here.
 */
export function Again() {
  const words = useWords().again;
  const lastWord = words.question.lastIndexOf(" ") + 1;
  return (
    <section data-chapter data-tone="paper" aria-labelledby="again-title" className="again">
      <h2 id="again-title" className="again-title t-title lines rise-in">
        {[...words.lines, words.again].map((line) => (
          <span key={line} className="rise">
            <span>{line}</span>
          </span>
        ))}
      </h2>
      <div className="again-message">
        <p className="again-caption">{words.caption}</p>
        <p className="t-statement">
          {words.said.map(({ text }) => (
            <Fragment key={text}>
              <span>{text}</span>{" "}
            </Fragment>
          ))}
          <strong>
            {words.question.slice(0, lastWord)}
            <span>{words.question.slice(lastWord)}</span>
          </strong>
        </p>
      </div>
      <p className="again-close t-statement">{words.close}</p>
      <dl className="again-known">
        {words.said.map(({ about, because }) => (
          <div key={about}>
            <dt>{about}</dt>
            <dd>{because}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
