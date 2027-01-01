import type { FocusContent, FocusResponse, ProposeFocusResponse } from "@myside/contracts";
import { ArrowRight } from "lucide-react";
import { useId, useState } from "react";
import { Button, Point } from "@/components/ui/button";
import { select } from "@/components/ui/field";
import { segment, segments } from "@/components/ui/segments";
import { useI18n } from "@/i18n/i18n";
import { ContentFields, isFilled, Labelled } from "./content-fields";
import { Failed } from "./known";
import { FocusProposalCard, type Outcome, type Trial } from "./proposal";
import { useProposeFocus } from "./queries";
import type { WishKind } from "./wish";

type Kind = WishKind;

/** The same as in a conversation, chosen from lists. It needs no model, and ends in the same proposal, which waits for a yes. */
export function Guided({
  datasetId,
  focus,
  onTry,
  first: wish = null,
}: {
  datasetId: string;
  focus: FocusResponse;
  /** What to begin with. */
  first?: WishKind | null;
  onTry: (trial: Trial) => void;
}) {
  const { t } = useI18n();
  const words = t.focus.guided;
  const known = t.focus.known;
  const id = useId();
  const { options } = focus;
  const [first] = options.measures;
  const [flag] = options.flags;
  const kinds: Kind[] = [
    ...(first && options.periods.length > 0 ? (["goal"] as const) : []),
    ...(flag && options.periods.length > 0 ? (["flag"] as const) : []),
    ...(first ? (["metrics"] as const) : []),
  ];
  const beginning = (kind: Kind): FocusContent | null => {
    const [period] = options.periods;
    if (kind === "goal" && first)
      return {
        ...{ kind, measure: first.measure, target: "", every: "month", isLimit: false },
        period: { kind: "latest" },
      };
    if (kind === "flag" && flag && period)
      return {
        ...{ kind, field: flag.field, op: "more_than", value: "", every: "month" },
        ...{ by: options.breakdowns[0] ?? null, period: { kind: "latest" } },
      };
    return first ? { kind: "metrics", measures: [first.measure] } : null;
  };
  const begin = kinds.find((one) => one === wish) ?? kinds[0] ?? "metrics";
  const [kind, setKind] = useState<Kind>(begin);
  const [content, setContent] = useState(() => beginning(begin));
  const [by, setBy] = useState("");
  const [prefer, setPrefer] = useState<"" | "charts" | "tables">("");
  const [made, setMade] = useState<ProposeFocusResponse | null>(null);
  const [settled, setSettled] = useState<Outcome | undefined>(undefined);
  const propose = useProposeFocus(datasetId);
  if (!content) return null;
  const isReady = isFilled(content);

  return (
    <div className="@container flex flex-col gap-4">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isReady) return;
          const contents: FocusContent[] = [
            content,
            ...(by && kind !== "flag" ? [{ kind: "breakdown" as const, field: by }] : []),
            ...(prefer ? [{ kind: "look" as const, prefer }] : []),
          ];
          propose.mutate(
            { contents },
            {
              onSuccess: (response) => {
                setSettled(undefined);
                setMade(response);
              },
            },
          );
        }}
      >
        <fieldset className={segments}>
          <legend className="sr-only">{words.title}</legend>
          {kinds.map((one) => (
            <label key={one} className={segment}>
              <input
                type="radio"
                name={id}
                checked={kind === one}
                className="sr-only"
                onChange={() => {
                  setKind(one);
                  setContent(beginning(one));
                }}
              />
              {words.options[one]}
            </label>
          ))}
        </fieldset>
        <div className="grid items-start gap-3.5 @md:grid-cols-2 @3xl:grid-cols-3">
          <ContentFields
            // The fields of another kind begin empty.
            key={kind}
            content={content}
            options={options}
            onChange={setContent}
          />
          {kind !== "flag" && options.breakdowns.length > 0 && (
            <Labelled label={known.by}>
              {(field) => (
                <select
                  id={field}
                  className={select}
                  value={by}
                  onChange={({ target }) => setBy(target.value)}
                >
                  <option value="">{known.noDivision}</option>
                  {options.breakdowns.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Labelled>
          )}
          <Labelled label={words.prefer}>
            {(field) => (
              <select
                id={field}
                className={select}
                value={prefer}
                onChange={({ target }) =>
                  setPrefer(
                    (["charts", "tables"] as const).find((one) => one === target.value) ?? "",
                  )
                }
              >
                <option value="">{words.either}</option>
                <option value="charts">{known.looks.charts}</option>
                <option value="tables">{known.looks.tables}</option>
              </select>
            )}
          </Labelled>
        </div>
        <Button type="submit" className="w-fit" disabled={!isReady || propose.isPending}>
          {words.show}
          <Point icon={ArrowRight} />
        </Button>
        {propose.isError && <Failed />}
      </form>
      {made && (
        <FocusProposalCard
          key={made.proposal.proposalId}
          datasetId={datasetId}
          conversationId={made.conversationId}
          proposal={made.proposal}
          disabled={false}
          settled={settled}
          onSettled={setSettled}
          onTry={onTry}
        />
      )}
    </div>
  );
}
