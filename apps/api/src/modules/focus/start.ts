import type { HomeResponse } from "@myside/contracts";
import type { Database } from "../../infrastructure/database.js";
import type { DatasetPerson } from "../dataset-api/analysis.js";
import { findDataset, listDatasets } from "../dataset-api/store.js";
import { placeOf, spoken } from "../datasets/grounding.js";
import { flat, wordsIn } from "../datasets/readings.js";
import { isForAll } from "./measures.js";
import type { Briefings } from "./pages.js";
import { asksAboutSelf } from "./statement.js";
import { listFocus } from "./store.js";

/*
 * What somebody says before they have opened any data. It finds the dataset that they mean by its title and the names of its columns, which costs
 * no reading of records, and asks where several could be meant. Amounts of different files are never put together.
 */

const MOST_FINDINGS = 6;

export function startFromHome(
  db: Database,
  briefings: Briefings,
  person: DatasetPerson,
  text: string,
): HomeResponse {
  const about = asksAboutSelf(text);
  if (about === "memory") return { kind: "memory" };
  const datasets = listDatasets(db, person);
  if (datasets.length === 0) return { kind: "nothing", reason: "no_data" };
  if (about) {
    const known = new Set(
      listFocus(db, person)
        .filter(({ content }) => !isForAll(content))
        .map(({ datasetId }) => datasetId),
    );
    const own = datasets.filter(({ id }) => known.has(id)).slice(0, MOST_FINDINGS);
    return own.length === 0
      ? { kind: "nothing", reason: "nothing_known" }
      : {
          kind: "findings",
          sources: own.map(({ id, title }) => {
            const { finding, briefing } = briefings.of(findDataset(db, person, id)).page;
            return { ...{ id, title, finding }, insight: briefing?.insight ?? null };
          }),
        };
  }
  const words = wordsIn(flat(text));
  const sources = datasets
    .map(({ id, title }) => {
      const { columns, grant } = findDataset(db, person, id);
      const names = [title, ...columns.filter((name) => Object.hasOwn(grant.fields, name))];
      const isNamed = names.some((name) => {
        const own = spoken(name);
        return own.length > 0 && placeOf(own, words) !== -1;
      });
      return { id, title, isNamed };
    })
    .toSorted((one, other) => Number(other.isNamed) - Number(one.isNamed));
  const named = sources.filter(({ isNamed }) => isNamed);
  const [only, ...others] = sources.length === 1 ? sources : named;
  return only && others.length === 0 ? { kind: "open", source: only } : { kind: "choose", sources };
}
