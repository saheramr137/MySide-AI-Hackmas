import { z } from "zod";

/** Words that the server makes, in both languages, so that changing the language needs no request. */
export const PhraseSchema = z.strictObject({ en: z.string().min(1), ar: z.string().min(1) });
export type Phrase = z.infer<typeof PhraseSchema>;
