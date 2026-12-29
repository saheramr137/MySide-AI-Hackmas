import type { DatabaseSync } from "node:sqlite";
import { baker, bakeryOrders, genericTasks, owner } from "@myside/contracts/fixtures";

/** Kept in the file's `user_version`. Increase it, and extend `prepareSchema`, with every change below. */
export const SCHEMA_VERSION = 7;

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
const RECORD_TABLES = {
  users: `
    id TEXT PRIMARY KEY ${notBlank("id")},
    name TEXT NOT NULL ${notBlank("name")},
    role TEXT NOT NULL CHECK (role IN ('owner', 'baker'))`,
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

const OTHER_TABLES = `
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
  -- A checked plan that one person can open again. It holds no result.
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

export function schemaVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

/**
 * Creates, fills or upgrades the database. Call it in a transaction, so that a failure leaves the file as
 * it was, and with foreign keys off: replacing a table would otherwise delete the rows that refer to it.
 */
export function prepareSchema(db: DatabaseSync): void {
  const version = schemaVersion(db);
  // Another server may have finished while this one waited for the transaction.
  if (version === SCHEMA_VERSION) return;
  if (version > SCHEMA_VERSION) {
    throw new Error("The database was written by a newer version of the application");
  }
  if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table'").get()) {
    if (version < 1) addRecordChecks(db);
  } else {
    createAndSeed(db);
  }
  if (version < 2) db.exec(PREFERENCES_TABLE);
  if (version < 3) db.exec(SIGN_IN_TABLES);
  if (version < 4) db.exec(QUESTIONS_TABLE);
  if (version < 5) db.exec(MEMORY_TABLES);
  if (version < 6) db.exec(PROVIDER_REQUESTS_TABLE);
  if (version < 7) db.exec(DATASET_TABLES);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

/** The first tables and records. Later ones are added by the steps that upgrade an older file. */
function createAndSeed(db: DatabaseSync): void {
  for (const [table, columns] of Object.entries(RECORD_TABLES)) {
    db.exec(`CREATE TABLE ${table} (${columns}) STRICT`);
  }
  db.exec(OTHER_TABLES);
  db.exec("INSERT INTO records_version VALUES (1, 1)");
  const addUser = db.prepare("INSERT INTO users VALUES (?, ?, ?)");
  for (const { user, role } of [owner, baker]) addUser.run(user.id, user.name, role);
  seedRecords(db);
}

/** Adds the synthetic orders and tasks to empty tables. */
export function seedRecords(db: DatabaseSync): void {
  const addOrder = db.prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)");
  bakeryOrders.forEach((order, position) =>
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

/** Version 0 to 1. SQLite cannot add a check to a table, so each is copied into a stricter one. */
function addRecordChecks(db: DatabaseSync): void {
  for (const [table, columns] of Object.entries(RECORD_TABLES)) {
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
}
