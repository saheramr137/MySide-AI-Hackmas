import { DatabaseSync } from "node:sqlite";
import { baker, exampleOrders, genericTasks, owner } from "@myside/contracts/fixtures";
import { z } from "zod";

// What JavaScript's trim() removes. SQLite's own trim() removes only spaces.
const WHITESPACE = `char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198,
  8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279)`;
const notBlank = (column: string) => `CHECK (trim(${column}, ${WHITESPACE}) <> '')`;
// The same rule as ClockTimeSchema. GLOB stops at a zero character, so the length is checked as well.
const CLOCK_TIME = `CHECK (
  octet_length(pickup_time) = 5
  AND (pickup_time GLOB '[01][0-9]:[0-5][0-9]' OR pickup_time GLOB '2[0-3]:[0-5][0-9]')
)`;

// Orders deliberately have no price or payment column: what is not stored cannot leak.
const FIRST_TABLES = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'baker'))
  ) STRICT;
  CREATE TABLE orders (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    customer TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    completed INTEGER NOT NULL CHECK (completed BETWEEN 0 AND quantity),
    pickup_time TEXT NOT NULL
  ) STRICT;
  CREATE TABLE tasks (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    priority TEXT NOT NULL CHECK (priority IN ('normal', 'urgent'))
  ) STRICT;
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE records_version (
    only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
    version INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE views (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    version INTEGER NOT NULL,
    spec TEXT,
    PRIMARY KEY (user_id, workspace)
  ) STRICT;
  CREATE TABLE previews (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    response TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE actions (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    action_id TEXT NOT NULL,
    request TEXT NOT NULL,
    response TEXT NOT NULL,
    PRIMARY KEY (user_id, action_id)
  ) STRICT;
`;

const users = (roles: string) => `
    id TEXT PRIMARY KEY ${notBlank("id")},
    name TEXT NOT NULL ${notBlank("name")},
    role TEXT NOT NULL CHECK (role IN (${roles}))`;
const CHECKED_TABLES = {
  users: users("'owner', 'baker'"),
  orders: `
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE ${notBlank("id")},
    customer TEXT NOT NULL ${notBlank("customer")},
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    completed INTEGER NOT NULL CHECK (completed BETWEEN 0 AND quantity),
    pickup_time TEXT NOT NULL ${CLOCK_TIME}`,
  tasks: `
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE ${notBlank("id")},
    title TEXT NOT NULL ${notBlank("title")},
    priority TEXT NOT NULL CHECK (priority IN ('normal', 'urgent'))`,
};

// Values the person has confirmed, within the limits of PreferencesSchema. Null means not set.
const PREFERENCES_TABLE = `
  CREATE TABLE preferences (
    user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version > 0),
    oven_capacity INTEGER CHECK (oven_capacity BETWEEN 1 AND 48),
    locale TEXT CHECK (locale IN ('en', 'ar'))
  ) STRICT;
`;

const SIGN_IN_TABLES = `
  -- The identity provider's own session, encrypted. A session without one belongs to a demo account.
  CREATE TABLE provider_sessions (
    token_hash TEXT PRIMARY KEY REFERENCES sessions (token_hash) ON DELETE CASCADE,
    session TEXT NOT NULL
  ) STRICT;
  CREATE TABLE sign_ins (
    state_hash TEXT PRIMARY KEY,
    code_verifier TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
`;

// What a person had said when they were asked a question. The question itself is in the preview.
const QUESTIONS_TABLE = `
  CREATE TABLE questions (
    preview_id TEXT PRIMARY KEY REFERENCES previews (id) ON DELETE CASCADE,
    request TEXT NOT NULL
  ) STRICT;
`;

/*
 * What people have confirmed about how they like to work, and what they have been asked about it. `about` names the
 * choice, such as "layout" or "sort:orders", so that only one memory can hold in the same circumstances.
 */
const MEMORY_TABLES = `
  CREATE TABLE memories (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version > 0),
    workspace TEXT,
    about TEXT NOT NULL,
    preference TEXT NOT NULL,
    situation TEXT,
    origin TEXT NOT NULL,
    confirmed_at TEXT NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX memory_places
    ON memories (tenant_id, user_id, about, ifnull(workspace, ''), ifnull(situation, ''));
  -- Not confirmed yet, so nothing reads these but the decision about them.
  CREATE TABLE memory_suggestions (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    changes TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE declined_suggestions (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    preference TEXT NOT NULL,
    PRIMARY KEY (user_id, workspace, preference)
  ) STRICT;
  -- The last approved views of each person, to notice a choice that they keep making.
  CREATE TABLE view_decisions (
    position INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    decision TEXT NOT NULL
  ) STRICT;
  -- A view for now, in front of the saved one. Its changes count in the version of the saved view.
  CREATE TABLE temporary_views (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    spec TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, workspace)
  ) STRICT;
  -- What the person's words were about, for a preview whose interpreter knows it.
  CREATE TABLE preview_subjects (
    preview_id TEXT PRIMARY KEY REFERENCES previews (id) ON DELETE CASCADE,
    asked TEXT NOT NULL
  ) STRICT;
`;

// Requests to paid services in the last day, to limit them. Never what was asked.
const PROVIDER_REQUESTS_TABLE = `
  CREATE TABLE provider_requests (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    service TEXT NOT NULL,
    requested_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX provider_requests_by_time ON provider_requests (service, requested_at);
`;

/*
 * Tables of any kind, with who may use them. Every key begins with the organization. Cells are kept as JSON and never
 * become SQL. The latest version is the one that people ask about.
 */
const DATASET_TABLES = `
  CREATE TABLE datasets (
    tenant_id TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL ${notBlank("title")},
    source TEXT NOT NULL CHECK (source IN ('example', 'import')),
    latest_version INTEGER NOT NULL CHECK (latest_version > 0),
    policy TEXT NOT NULL,
    policy_version INTEGER NOT NULL CHECK (policy_version > 0),
    PRIMARY KEY (tenant_id, id)
  ) STRICT;
  CREATE TABLE dataset_versions (
    tenant_id TEXT NOT NULL,
    dataset_id TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0),
    columns TEXT NOT NULL,
    rows TEXT NOT NULL,
    interpretations TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (tenant_id, dataset_id, version),
    FOREIGN KEY (tenant_id, dataset_id) REFERENCES datasets (tenant_id, id) ON DELETE CASCADE
  ) STRICT;
  CREATE TRIGGER dataset_versions_never_change BEFORE UPDATE ON dataset_versions
    BEGIN SELECT raise(ABORT, 'a version of a dataset never changes'); END;
  -- Files that were read and not confirmed yet. Deleted after half an hour, or when they are confirmed.
  CREATE TABLE dataset_imports (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE dataset_conversations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    dataset_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    state TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
`;

// A checked plan that one person can open again. It holds no result.
const SAVED_VIEWS_TABLE = `
  CREATE TABLE saved_views (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    dataset_id TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0),
    title TEXT NOT NULL ${notBlank("title")},
    display TEXT NOT NULL,
    view TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (tenant_id, dataset_id) REFERENCES datasets (tenant_id, id) ON DELETE CASCADE
  ) STRICT;
`;

// What somebody has confirmed about themselves and their data. It goes with the person and with the dataset.
const FOCUS_TABLE = `
  CREATE TABLE focus_items (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    dataset_id TEXT,
    about TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0),
    content TEXT NOT NULL,
    said TEXT,
    confirmed_at INTEGER NOT NULL,
    FOREIGN KEY (tenant_id, dataset_id) REFERENCES datasets (tenant_id, id) ON DELETE CASCADE
  ) STRICT;
  CREATE UNIQUE INDEX focus_items_one_of_each ON focus_items (tenant_id, user_id, ifnull(dataset_id, ''), about);
`;

/*
 * Who has allowed a copy of their conditions for searching, and what still has to be copied or removed there. A job holds IDs and no text. It does not
 * go with the person, because a copy of somebody who is gone has to be removed as well.
 */
const MEMORY_COPY_TABLES = `
  CREATE TABLE memory_copy_consents (
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    given_at INTEGER NOT NULL,
    PRIMARY KEY (tenant_id, user_id)
  ) STRICT;
  CREATE TABLE memory_copy_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    namespace TEXT NOT NULL,
    memory_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('put', 'remove')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX memory_copy_jobs_by_memory ON memory_copy_jobs (memory_id, id);
`;

/**
 * What each version changed: the first step leads from version 0 to 1. A released step never changes, because there are files that
 * it has made. Once a table was added to one, and then two kinds of file had the number 7. Every change is a new step at the end.
 */
const STEPS: ((db: DatabaseSync) => void)[] = [
  (db) => {
    for (const [table, columns] of Object.entries(CHECKED_TABLES)) replaceTable(db, table, columns);
  },
  (db) => db.exec(PREFERENCES_TABLE),
  (db) => db.exec(SIGN_IN_TABLES),
  (db) => db.exec(QUESTIONS_TABLE),
  (db) => db.exec(MEMORY_TABLES),
  (db) => db.exec(PROVIDER_REQUESTS_TABLE),
  (db) => db.exec(DATASET_TABLES),
  (db) => {
    completeConversations(db);
    replaceTable(db, "users", users("'owner', 'baker', 'personal'"));
    // One kind of version 7 has it already. Which kind a file is was found out before.
    if (!structureOf(db).has("saved_views")) db.exec(SAVED_VIEWS_TABLE);
  },
  (db) => db.exec(FOCUS_TABLE),
  (db) => db.exec(MEMORY_COPY_TABLES),
];

/** Kept in the file's `user_version`. */
export const SCHEMA_VERSION = STEPS.length;

/** The tables, indexes and triggers by name, each as the statement that made it. */
type Structure = Map<string, string>;

function structureOf(db: DatabaseSync): Structure {
  // What SQLite keeps for itself, such as its statistics, can differ between files.
  const rows = db
    .prepare("SELECT name, sql FROM sqlite_schema WHERE substr(name, 1, 7) <> 'sqlite_'")
    .all() as { name: string; sql: string }[];
  return new Map(
    rows.map(({ name, sql }) => {
      // SQLite puts quotes around the name of a table that has been renamed, and spaces make no difference.
      const plain = sql
        .replace(`"${name}"`, () => name)
        .replace(/\s*([(),])\s*|\s+/g, (_, mark?: string) => mark ?? " ");
      return [name, plain];
    }),
  );
}

const known = new Map<number, Structure[]>();

/** What a file of this version can look like, made by the same steps that such a file went through. */
function structuresOf(version: number): Structure[] {
  let structures = known.get(version);
  if (!structures) {
    const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
    try {
      db.exec(FIRST_TABLES);
      for (const step of STEPS.slice(0, version)) step(db);
      structures = [structureOf(db)];
      if (version === 7) {
        db.exec(SAVED_VIEWS_TABLE);
        structures.unshift(structureOf(db));
      }
    } finally {
      db.close();
    }
    known.set(version, structures);
  }
  return structures;
}

/** Nothing if they are the same. Names that MySide does not know are only counted, because they could be anything. */
function differences(expected: Structure, found: Structure): string[] {
  const missing = [...expected].filter(([name, sql]) => found.get(name) !== sql);
  const unknown = [...found.keys()].filter((name) => !expected.has(name));
  return [
    ...missing.map(([name]) => `${name} is missing or different`),
    ...(unknown.length ? [`${unknown.length} more that are not known`] : []),
  ];
}

/** Refuses a file whose structure is not that of its version, because no step could know what it is changing. */
function checkStructure(db: DatabaseSync, version: number): void {
  const found = structureOf(db);
  const possible = version < 0 ? [] : structuresOf(version);
  const [closest = ["there is no such version"]] = possible
    .map((expected) => differences(expected, found))
    .sort((a, b) => a.length - b.length);
  if (closest.length === 0) return;
  throw new Error(
    `The database is not one of version ${version}, as it says: ${closest.join(", ")}. Nothing was changed.`,
  );
}

function schemaVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

const isEmpty = (db: DatabaseSync) => schemaVersion(db) === 0 && structureOf(db).size === 0;

/** Whether `prepareSchema` has something to do. Only reads, and throws if the file is not one that MySide has made. */
export function needsPreparing(db: DatabaseSync): boolean {
  const version = schemaVersion(db);
  if (version > SCHEMA_VERSION) {
    throw new Error("The database was written by a newer version of the application");
  }
  if (isEmpty(db)) return true;
  checkStructure(db, version);
  return version < SCHEMA_VERSION;
}

/**
 * Creates, fills or upgrades the database. Call it in a transaction, so that a failure leaves the file as
 * it was, and with foreign keys off: replacing a table would otherwise delete the rows that refer to it.
 */
export function prepareSchema(db: DatabaseSync, seedDemo = true): void {
  // Another server may have finished while this one waited for the transaction.
  if (!needsPreparing(db)) return;
  if (db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 0) {
    throw new Error("The database cannot be upgraded while foreign keys are on");
  }
  const isNew = isEmpty(db);
  if (isNew) db.exec(FIRST_TABLES);
  // First, because a value that was never allowed can fit a rule that a step changes.
  else checkRecords(db);
  for (const step of STEPS.slice(schemaVersion(db))) step(db);
  if (isNew) {
    db.exec("INSERT INTO records_version VALUES (1, 1)");
    if (seedDemo) seed(db);
  }
  // Before the transaction ends, and with it the way back.
  checkStructure(db, SCHEMA_VERSION);
  checkRecords(db);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

/** Reads the whole file, so only for one that is upgraded or new. */
function checkRecords(db: DatabaseSync): void {
  const broken = db.prepare('SELECT DISTINCT "table" AS name FROM pragma_foreign_key_check').all();
  if (broken.length > 0) {
    const tables = broken.map(({ name }) => String(name)).join(", ");
    throw new Error(
      `The database cannot be upgraded: something that ${tables} refers to is missing`,
    );
  }
  // Also finds a value that a check does not allow. The result is not repeated, because it is about people's records.
  const { integrity_check: result } = db.prepare("PRAGMA integrity_check(1)").get() ?? {};
  if (result !== "ok") {
    throw new Error(
      "The database cannot be upgraded: it is damaged, or has a value that is not allowed",
    );
  }
}

/** WorkOS identities cannot have either of these two local fixture IDs. */
export function hasDemoAccounts(db: DatabaseSync): boolean {
  return !!db.prepare("SELECT 1 FROM users WHERE id IN (?, ?)").get(owner.user.id, baker.user.id);
}

function seed(db: DatabaseSync): void {
  const addUser = db.prepare("INSERT INTO users VALUES (?, ?, ?)");
  for (const { user, role } of [owner, baker]) addUser.run(user.id, user.name, role);
  seedRecords(db);
}

/** Adds the synthetic orders and tasks to empty tables. */
export function seedRecords(db: DatabaseSync): void {
  const addOrder = db.prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)");
  exampleOrders.forEach((order, position) =>
    addOrder.run(
      position,
      order.id,
      order.customer,
      order.quantity,
      order.completed,
      order.pickupTime,
    ),
  );
  const addTask = db.prepare("INSERT INTO tasks VALUES (?, ?, ?, ?)");
  genericTasks.forEach((task, position) =>
    addTask.run(position, task.id, task.title, task.priority),
  );
}

/**
 * SQLite cannot change a check, so the rows are copied into a new table (https://sqlite.org/lang_altertable.html#otheralter).
 * For a table with the same columns, and without an index or a trigger of its own.
 */
function replaceTable(db: DatabaseSync, table: string, columns: string): void {
  try {
    db.exec(`
      CREATE TABLE new_${table} (${columns}) STRICT;
      INSERT INTO new_${table} SELECT * FROM ${table};
      DROP TABLE ${table};
      ALTER TABLE new_${table} RENAME TO ${table};
    `);
  } catch (cause) {
    // Deliberately not repaired or removed here: only a person can say what the value should be.
    throw new Error(`The database cannot be upgraded: check the stored ${table}`, { cause });
  }
}

/** What both kinds of version 7 wrote about a conversation. Only one of them knew the answers. */
const ConversationSchema = z.looseObject({
  turns: z.array(z.unknown()),
  answers: z.array(z.looseObject({ id: z.string(), canKeep: z.boolean() })).optional(),
  chosen: z.array(z.unknown()),
  open: z.looseObject({}).nullable(),
});

/** Gives an empty list of answers to those that have none, because such a conversation can go on without them. */
function completeConversations(db: DatabaseSync): void {
  const complete = db.prepare(
    "UPDATE dataset_conversations SET state = json_set(state, '$.answers', json('[]')) WHERE id = ?",
  );
  const stored = db.prepare("SELECT id, state FROM dataset_conversations").all() as {
    id: string;
    state: string;
  }[];
  for (const { id, state } of stored) {
    const conversation = readConversation(state);
    if (!conversation) {
      // Without the reason, which can quote what somebody has said.
      throw new Error("The database cannot be upgraded: check the stored dataset_conversations");
    }
    if (!conversation.answers) complete.run(id);
  }
}

/** Read as the application reads it, so that nothing passes here and fails there. */
function readConversation(state: string) {
  try {
    return ConversationSchema.safeParse(JSON.parse(state)).data;
  } catch {
    return undefined;
  }
}
