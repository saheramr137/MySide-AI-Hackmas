import { z } from "zod";
import { isPineconeAddress } from "../../config/env.js";
import { API_VERSION, StatusError, TEXT_FIELD } from "./memory-index.js";

/*
 * Where the index is, as Pinecone itself says. The key goes to the fixed address of Pinecone first, and then only to an address that Pinecone has named
 * for this key. So an address in the settings that is not one of its indexes never gets it.
 */

const CONTROL = "https://api.pinecone.io";

export interface IndexSettings {
  apiKey: string;
  name?: string | undefined;
  url?: string | undefined;
}
/** A problem that only somebody who changes the settings or the index can solve. Whatever can pass is thrown instead. */
export type FoundIndex = { url: string } | { problem: string };

const IndexSchema = z.object({
  name: z.string(),
  host: z.string(),
  status: z.object({ ready: z.boolean() }),
  schema: z.object({
    fields: z.record(
      z.string(),
      z.object({ type: z.string(), embed: z.object({ model: z.string() }).nullish() }),
    ),
  }),
});
const ListSchema = z.object({ indexes: z.array(z.unknown()) });

export async function findIndex(
  { apiKey, name, url }: IndexSettings,
  signal: AbortSignal,
  control = CONTROL,
): Promise<FoundIndex> {
  const ask = async (path: string): Promise<unknown> => {
    const response = await fetch(`${control}${path}`, {
      headers: { "Api-Key": apiKey, "X-Pinecone-Api-Version": API_VERSION },
      redirect: "error",
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new StatusError(response.status);
    }
    return response.json();
  };
  const wanted = url === undefined ? null : new URL(url).hostname;
  let index: z.infer<typeof IndexSchema> | undefined;
  try {
    index =
      name === undefined
        ? ListSchema.parse(await ask("/indexes"))
            .indexes.flatMap((one) => IndexSchema.safeParse(one).data ?? [])
            .find(({ host }) => host === wanted)
        : IndexSchema.parse(await ask(`/indexes/${encodeURIComponent(name)}`));
  } catch (error) {
    const status = error instanceof StatusError ? error.status : null;
    if (status === 401 || status === 403) return { problem: "Pinecone refuses PINECONE_API_KEY" };
    if (status === 404) return { problem: "Pinecone has no index with the name in PINECONE_INDEX" };
    throw error;
  }
  if (!index)
    return { problem: "PINECONE_API_KEY has no index at the address in PINECONE_INDEX_URL" };
  const { host, status, schema } = index;
  if (wanted !== null && host !== wanted)
    return { problem: "PINECONE_INDEX and PINECONE_INDEX_URL are two different indexes" };
  const address = `https://${host}`;
  if (!isPineconeAddress(address)) return { problem: "the index has no address at pinecone.io" };
  const field = schema.fields[TEXT_FIELD];
  if (field?.type === "semantic_text")
    return { problem: "the index is of an older kind, without documents. Make a new one" };
  if (!field?.embed) {
    return { problem: `the index makes no vectors from a field with the name ${TEXT_FIELD}` };
  }
  if (!status.ready) throw new Error("The index is not ready yet");
  return { url: address };
}
