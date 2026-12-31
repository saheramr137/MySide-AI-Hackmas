import { Plus } from "lucide-react";
import type { VisitorDemo } from "./open-workspace";
import { Photo } from "./photo";
import { useWords } from "./words";
import { WorkspaceWay } from "./workspace-way";
import "./pilot.css";

/** The offer, with its price, and what somebody would want to know before they accept it. */
export function Pilot({ demo }: { demo: VisitorDemo | null }) {
  const words = useWords().pilot;
  const { price } = words;
  return (
    <>
      <section
        id="pilot"
        data-chapter
        data-tone="paper"
        aria-labelledby="pilot-title"
        className="pilot"
      >
        <h2 id="pilot-title" className="pilot-title t-giant">
          {words.title}
        </h2>
        <div className="pilot-photo grain">
          <Photo
            name="face"
            width={1600}
            height={900}
            sizes="(max-width: 64rem) 230vw, 110vw"
            focus="50% 0"
          />
          {/* The same line once more, in the light of this side. Where the photograph ends, the other one goes on. */}
          <p aria-hidden className="pilot-title t-giant">
            {words.title}
          </p>
        </div>
        <div className="pilot-offer">
          <p className="t-statement">{words.text}</p>
          <WorkspaceWay demo={demo} />
          <div className="pilot-price">
            <h3>{price.title}</h3>
            <p>
              <strong>{price.amount}</strong> <span>{price.per}</span>
            </p>
            <p>{price.note}</p>
          </div>
        </div>
      </section>

      <section
        id="questions"
        data-chapter
        data-tone="paper"
        data-within="pilot"
        aria-labelledby="questions-title"
        className="questions"
      >
        <h2 id="questions-title" className="t-title">
          {words.questions}
        </h2>
        <div>
          {words.faq.map(({ question, answer }, index) => (
            <details key={question} open={index === 0}>
              <summary>
                <h3>{question}</h3>
                <Plus aria-hidden />
              </summary>
              <p className="t-lead">{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
