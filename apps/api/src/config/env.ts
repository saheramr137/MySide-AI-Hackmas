import { join } from "node:path";
import { z } from "zod";

// apps/api/data, from both src/ (tsx) and dist/ (node).
const DEFAULT_DATABASE = join(import.meta.dirname, "../../data/myside.db");

// `KEY=` in an env file means "unset", so defaults apply.
const emptyAsUnset = (value: unknown) => (value === "" ? undefined : value);

const EnvSchema = z.object({
  /**
   * Who may register on the page of WorkOS. "0" is nobody, and "1" is people whom the organization has invited. "open" is anyone:
   * each gets an empty workspace of their own, and nobody becomes a member of the organization.
   */
  WORKOS_SIGN_UP: z.preprocess(emptyAsUnset, z.enum(["0", "1", "open"]).default("0")),
  /** How many personal accounts there can be, because anyone can store data then. At 0, nobody new comes in. */
  PERSONAL_ACCOUNTS: z.preprocess(
    emptyAsUnset,
    z.coerce.number().int().min(0).max(10_000).optional(),
  ),
  /** A secret. Without it, the agent has no model. */
  GEMINI_API_KEY: z.preprocess(emptyAsUnset, z.string().trim().min(1).optional()),
  GEMINI_MODEL: z.preprocess(emptyAsUnset, z.string().trim().min(1).optional()),
  /** 0 stops every request to the AI providers, without a new version of the app. */
  DAILY_REQUEST_LIMIT: z.preprocess(emptyAsUnset, z.coerce.number().int().min(0).optional()),
  /** How many calls to the model may be sent, with retries. The defaults fit Gemini's free tier. */
  MODEL_CALLS_PER_DAY: z.preprocess(emptyAsUnset, z.coerce.number().int().min(0).optional()),
  MODEL_CALLS_PER_MINUTE: z.preprocess(emptyAsUnset, z.coerce.number().int().min(1).optional()),
  /** How many visitors can have a demonstration of their own at once. 0, the default, offers none. */
  VISITOR_DEMOS: z.preprocess(emptyAsUnset, z.coerce.number().int().min(0).max(500).default(0)),
  /** How many of the calls to the model in a day demonstrations may use. */
  DEMO_MODEL_CALLS_PER_DAY: z.preprocess(emptyAsUnset, z.coerce.number().int().min(0).optional()),
  /** The header in which the proxy in front of the server names the visitor's address. */
  CLIENT_ADDRESS_HEADER: z.preprocess(emptyAsUnset, z.string().trim().toLowerCase().optional()),
  HOST: z.preprocess(emptyAsUnset, z.string().default("127.0.0.1")),
  PORT: z.preprocess(emptyAsUnset, z.coerce.number().int().min(1).max(65535).default(3000)),
  DATABASE_PATH: z.preprocess(emptyAsUnset, z.string().default(DEFAULT_DATABASE)),
});

/** True when only programs on this machine can connect. */
export const isLoopback = (host: string) => ["127.0.0.1", "::1", "localhost"].includes(host);

/** An origin such as "https://myside.example". Plain HTTP is only for this machine. */
const OriginSchema = z.string().transform((value, context) => {
  const url = URL.canParse(value) ? new URL(value) : null;
  const isSafe =
    url?.protocol === "https:" || (url?.protocol === "http:" && isLoopback(url.hostname));
  if (!url || !isSafe || url.href !== `${url.origin}/`) {
    context.addIssue({ code: "custom", message: "Expected an origin" });
    return z.NEVER;
  }
  return url.origin;
});

const SignInSchema = z.object({
  APP_URL: OriginSchema,
  WORKOS_API_KEY: z.string().startsWith("sk_"),
  WORKOS_CLIENT_ID: z.string().startsWith("client_"),
  WORKOS_COOKIE_PASSWORD: z.string().min(32),
  WORKOS_ORGANIZATION_ID: z.string().startsWith("org_"),
});

/** Where private data is sent. Plain HTTP is only for the Sprites network and this machine. */
const PrivateAddressSchema = z.string().refine((value) => {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, search, hash, username } = new URL(value);
  const isPrivate = hostname === "sprite.internal" || isLoopback(hostname);
  const isSafe = protocol === "https:" || (protocol === "http:" && isPrivate);
  return isSafe && !search && !hash && !username;
});

/**
 * On a Sprite, a connector holds the key and the server knows only its address. Elsewhere the key itself
 * is needed.
 */
const SpeechSchema = z
  .object({
    DEEPGRAM_CONNECTOR_URL: z.preprocess(emptyAsUnset, PrivateAddressSchema.optional()),
    /** Separated by commas. Off by default, because Deepgram charges extra for them. */
    DEEPGRAM_KEYTERMS: z.preprocess(
      emptyAsUnset,
      z
        .string()
        .transform((list) =>
          list
            .split(",")
            .map((term) => term.trim())
            .filter(Boolean),
        )
        // Deepgram refuses more than 500 tokens, and advises 20 to 50 terms.
        .refine((terms) => terms.length <= 50 && terms.every((term) => term.length <= 40))
        .optional(),
    ),
    DEEPGRAM_API_KEY: z.preprocess(emptyAsUnset, z.string().min(20).optional()),
    /** Who may get words about made-up records to read them aloud. Nobody, unless they are named: it can cost money. */
    SPEECH_OUTPUT: z.preprocess(
      emptyAsUnset,
      z
        .string()
        .default("")
        .transform((list) => [
          ...new Set(
            list
              .split(",")
              .map((name) => name.trim().toLowerCase())
              .filter(Boolean),
          ),
        ])
        .pipe(z.array(z.enum(["deepgram", "gemini"]))),
    ),
  })
  .refine((speech) => !(speech.DEEPGRAM_CONNECTOR_URL && speech.DEEPGRAM_API_KEY), {
    message: "Use a connector or a key, not both",
    path: ["DEEPGRAM_API_KEY"],
  })
  .refine(
    (speech) =>
      !speech.SPEECH_OUTPUT.includes("deepgram") ||
      Boolean(speech.DEEPGRAM_CONNECTOR_URL ?? speech.DEEPGRAM_API_KEY),
    { message: "Deepgram is not configured", path: ["SPEECH_OUTPUT"] },
  );

/**
 * Box, only through a Sprites connector: the server never holds a credential for it. Each address is everything in front of
 * "/folders" or "/files", so that it can follow whatever form the gateway needs.
 */
const FilesSchema = z
  .object({
    BOX_CONNECTOR_URL: PrivateAddressSchema,
    /** Not "0", which is the folder that holds everything. */
    BOX_ORDERS_FOLDER_ID: z.string().regex(/^[1-9]\d{0,30}$/),
    /** Box takes files at another address than it answers questions. Without these two, reports can only be downloaded. */
    BOX_UPLOAD_CONNECTOR_URL: z.preprocess(emptyAsUnset, PrivateAddressSchema.optional()),
    BOX_REPORTS_FOLDER_ID: z.preprocess(
      emptyAsUnset,
      z
        .string()
        .regex(/^[1-9]\d{0,30}$/)
        .optional(),
    ),
  })
  .refine((box) => !box.BOX_UPLOAD_CONNECTOR_URL === !box.BOX_REPORTS_FOLDER_ID, {
    message: "Set both or neither",
    path: ["BOX_REPORTS_FOLDER_ID"],
  })
  .refine((box) => box.BOX_ORDERS_FOLDER_ID !== box.BOX_REPORTS_FOLDER_ID, {
    message: "A report must not look like a file with orders",
    path: ["BOX_REPORTS_FOLDER_ID"],
  });

/** Google itself, which is asked unless another address is set. */
export const GEMINI_URL = "https://generativelanguage.googleapis.com";

/** The gateway of Sprites 2 and of Sprites 1, and the path of one connection for Gemini in it. */
const SPRITES_GATEWAYS = ["http://sprite.internal", "https://api.sprites.dev"];
const GEMINI_CONNECTION = /^\/v1\/gateway\/gemini\/[\w-]+$/;

/**
 * Where the key and what people ask are sent: to Google or its connector, and to nobody else. The SDK appends a path to this as
 * text, so it has to be written exactly as it is read. A "?" at the end, for example, would turn that path into a question.
 */
const geminiSchema = (allowsStandIn: boolean) => {
  const isTrusted = ({ origin, protocol, hostname }: URL, path: string) => {
    if (origin === GEMINI_URL) return path === "";
    const isConnection = GEMINI_CONNECTION.test(path);
    if (SPRITES_GATEWAYS.includes(origin)) return isConnection;
    const isStandIn = allowsStandIn && protocol === "http:" && isLoopback(hostname);
    return isStandIn && (path === "" || isConnection);
  };
  const AddressSchema = z
    .string()
    .transform((value) => value.trim().replace(/\/$/, ""))
    .refine((address) => {
      if (!URL.canParse(address)) return false;
      const url = new URL(address);
      const path = url.pathname.replace(/\/$/, "");
      return address === url.origin + path && isTrusted(url, path);
    });
  return z.object({
    GOOGLE_GEMINI_BASE_URL: z.preprocess(emptyAsUnset, AddressSchema.optional()),
    /** The next part of the address. Google's stable version, or the one that the connector was tried with. */
    GOOGLE_GENAI_API_VERSION: z.preprocess(
      emptyAsUnset,
      z
        .string()
        .trim()
        .pipe(z.enum(["v1", "v1beta"]))
        .optional(),
    ),
  });
};

/** Where a copy of conditions is kept for searching, for people who have allowed it. */
export interface MemoryCopyAddress {
  /** Of the index, of a connector, or of a stand-in. */
  url?: string;
  /** Of the index. Pinecone says where it is. */
  name?: string;
  /** Not with a connector, which holds the key itself. */
  apiKey?: string;
  /** A stand-in for tests on this machine, which Pinecone does not know. */
  isStandIn?: true;
}
export interface MemoryCopySettings {
  /** Null when there is none. Everything works without it. */
  memoryCopy: MemoryCopyAddress | null;
  /** Why there is none although something is set. It names variables, and never a value. */
  memoryCopyProblem: string | null;
}

/** An address of Pinecone itself. The key is sent nowhere else, whatever is in the settings. */
export function isPineconeAddress(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port, username, password, pathname, search, hash } = new URL(address);
  return (
    protocol === "https:" &&
    /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+pinecone\.io$/.test(hostname) &&
    [port, username, password, search, hash].every((part) => part === "") &&
    pathname === "/"
  );
}

/**
 * The search copy is a help and nothing more. So whatever is missing or wrong here switches off the copy alone: it is said at the start, and never
 * keeps the server from starting, as the settings of the other providers do.
 */
export function memoryCopyIn(
  source: NodeJS.ProcessEnv,
  allowsStandIn: boolean,
): MemoryCopySettings {
  const given = (name: string) => source[name]?.trim() ?? "";
  const [connector, url, index, apiKey] = [
    given("PINECONE_CONNECTOR_URL"),
    given("PINECONE_INDEX_URL"),
    given("PINECONE_INDEX"),
    given("PINECONE_API_KEY"),
  ];
  const off = (memoryCopyProblem: string | null): MemoryCopySettings => ({
    ...{ memoryCopy: null, memoryCopyProblem },
  });
  const on = (memoryCopy: MemoryCopyAddress): MemoryCopySettings => ({
    ...{ memoryCopy, memoryCopyProblem: null },
  });
  if (![connector, url, index, apiKey].some(Boolean)) return off(null);
  if (connector) {
    if (url) return off("use PINECONE_CONNECTOR_URL or PINECONE_INDEX_URL, not both");
    return PrivateAddressSchema.safeParse(connector).success
      ? on({ url: connector })
      : off("PINECONE_CONNECTOR_URL is not a private address");
  }
  if (!apiKey) return off("PINECONE_API_KEY is missing");
  if (apiKey.length < 20 || /\s/.test(apiKey)) return off("PINECONE_API_KEY is not a complete key");
  if (!url && !index) return off("PINECONE_INDEX is missing, the name of the index");
  if (index && !/^[a-z0-9](?:[a-z0-9-]{0,43}[a-z0-9])?$/.test(index))
    return off("PINECONE_INDEX is not the name of an index");
  if (!url) return on({ name: index, apiKey });
  const isStandIn =
    allowsStandIn && URL.canParse(url) && isLoopback(new URL(url).hostname) && !/[?#@]/.test(url);
  if (isStandIn) return on({ url, apiKey, isStandIn });
  return isPineconeAddress(url)
    ? on({ url, apiKey, ...(index && { name: index }) })
    : off("PINECONE_INDEX_URL is no address of an index at pinecone.io");
}

export type Env = z.infer<typeof EnvSchema> &
  z.infer<ReturnType<typeof geminiSchema>> &
  z.infer<typeof SpeechSchema> &
  MemoryCopySettings & {
    NODE_ENV: string | undefined;
    /** Null when none of its variables is set. */
    signIn: z.infer<typeof SignInSchema> | null;
    box: z.infer<typeof FilesSchema> | null;
  };

/** Fails fast at startup. The message names variables but never prints their values. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // All or nothing: a server that is only partly configured must not fall back to demo accounts.
  const wantsSignIn = Object.keys(SignInSchema.shape).some((name) => source[name]);
  const wantsBox = Object.keys(FilesSchema.shape).some((name) => source[name]);
  // Only real accounts may use it, so without them it would be connected for nobody.
  if (wantsBox && !wantsSignIn) throw new Error("Box needs sign-in with WorkOS");
  const env = parse(EnvSchema, source);
  if (env.WORKOS_SIGN_UP !== "0" && (!wantsSignIn || !source.DATABASE_PATH?.trim())) {
    throw new Error("WORKOS_SIGN_UP requires WorkOS and an explicit DATABASE_PATH");
  }
  // A stand-in for tests, which only a server for this machine alone may ask.
  const allowsStandIn = isLoopback(env.HOST) && source.NODE_ENV !== "production";
  const speech = parse(SpeechSchema, source);
  if (speech.SPEECH_OUTPUT.includes("gemini") && !env.GEMINI_API_KEY) {
    throw new Error("Invalid environment variables: SPEECH_OUTPUT");
  }
  return {
    ...env,
    ...parse(geminiSchema(allowsStandIn), source),
    ...speech,
    ...memoryCopyIn(source, allowsStandIn),
    NODE_ENV: source.NODE_ENV,
    signIn: wantsSignIn ? parse(SignInSchema, source) : null,
    box: wantsBox ? parse(FilesSchema, source) : null,
  };
}

function parse<T>(schema: z.ZodType<T>, source: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid environment variables: ${names.join(", ")}`);
  }
  return result.data;
}

/** Demo accounts have no password: never in production, beside real sign-in, or for other machines. */
export const allowsDemoSignIn = ({ HOST, NODE_ENV, signIn }: Env) =>
  isLoopback(HOST) && NODE_ENV !== "production" && !signIn;
