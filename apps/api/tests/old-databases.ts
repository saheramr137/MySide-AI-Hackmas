import { createHash } from "node:crypto";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

/*
 * Database files as earlier versions of the application left them. The definitions are copies from the commits that are named
 * here, and not made with `schema.ts`: a test of an upgrade must not follow a mistake in it. Never change them.
 */

const WHITESPACE = `char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198,
  8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279)`;
const notBlank = (column: string) => `CHECK (trim(${column}, ${WHITESPACE}) <> '')`;

/** 8606504, before the version was stored. */
const RECORDS_0 = {
  users: `
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'baker'))`,
  orders: `
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    customer TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    completed INTEGER NOT NULL CHECK (completed BETWEEN 0 AND quantity),
    pickup_time TEXT NOT NULL`,
  tasks: `
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    priority TEXT NOT NULL CHECK (priority IN ('normal', 'urgent'))`,
};
/** 85c2a42 */
const RECORDS_1 = {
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
    pickup_time TEXT NOT NULL CHECK (
  octet_length(pickup_time) = 5
  AND (pickup_time GLOB '[01][0-9]:[0-5][0-9]' OR pickup_time GLOB '2[0-3]:[0-5][0-9]')
)`,
  tasks: `
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE ${notBlank("id")},
    title TEXT NOT NULL ${notBlank("title")},
    priority TEXT NOT NULL CHECK (priority IN ('normal', 'urgent'))`,
};
/** In versions 0 and 1 alike. */
const OTHERS_0 = `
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
/** What each later version added. */
const ADDED: Record<number, string> = {
  // 5c33282
  2: `
  CREATE TABLE preferences (
    user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version > 0),
    oven_capacity INTEGER CHECK (oven_capacity BETWEEN 1 AND 48),
    locale TEXT CHECK (locale IN ('en', 'ar'))
  ) STRICT;`,
  // b0bc011 and 42bf020
  3: `
  CREATE TABLE provider_sessions (
    token_hash TEXT PRIMARY KEY REFERENCES sessions (token_hash) ON DELETE CASCADE,
    session TEXT NOT NULL
  ) STRICT;
  CREATE TABLE sign_ins (
    state_hash TEXT PRIMARY KEY,
    code_verifier TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;`,
  // fe83f84
  4: `
  CREATE TABLE questions (
    preview_id TEXT PRIMARY KEY REFERENCES previews (id) ON DELETE CASCADE,
    request TEXT NOT NULL
  ) STRICT;`,
  // f118321
  5: `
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
  CREATE TABLE view_decisions (
    position INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    decision TEXT NOT NULL
  ) STRICT;
  CREATE TABLE temporary_views (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    spec TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, workspace)
  ) STRICT;
  CREATE TABLE preview_subjects (
    preview_id TEXT PRIMARY KEY REFERENCES previews (id) ON DELETE CASCADE,
    asked TEXT NOT NULL
  ) STRICT;`,
  // 75c3297, which is what runs on the Sprite.
  6: `
  CREATE TABLE provider_requests (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    service TEXT NOT NULL,
    requested_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX provider_requests_by_time ON provider_requests (service, requested_at);`,
  // beac10a, for #48.
  7: `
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
  ) STRICT;`,
};
/** 6300b11, which joined the branches, had this in version 7 as well, under the same number. */
const SAVED_VIEWS = `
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
  ) STRICT;`;

export type OldVersion = 0 | 1 | 2 | 3 | 4 | 5 | 6 | "7 of #48" | "7 joined";
export const OLD_VERSIONS: OldVersion[] = [0, 1, 2, 3, 4, 5, 6, "7 of #48", "7 joined"];

export const numberOf = (version: OldVersion) => (typeof version === "number" ? version : 7);

/** An organization's own, and a person of each kind. Personal accounts were stored as bakers, and nothing here says so. */
export const TENANT = "org_studio";
export const PEOPLE = {
  owner: { id: "user_real_owner", name: "Nadia", role: "owner" },
  baker: { id: "user_real_baker", name: "Karim", role: "baker" },
  personal: { id: "user_real_person", name: "Salma", role: "baker" },
} as const;

/** The cookie of a session that began before the upgrade. Only its hash is stored. */
export const cookieOf = (id: string) => `myside_session=cookie-${id}`;
const tokenHash = (id: string) => createHash("sha256").update(`cookie-${id}`).digest("hex");

/** An import that #48 had confirmed, with a request that the browser could send again. */
export const CONFIRMED = {
  importId: "import-confirmed",
  request: {
    ...{ actionId: "0c9d0f1e-6f0a-4a55-9a1b-3f1d2c5b7e90", title: "Lessons" },
    ...{ replaces: null, shared: false },
    columns: ["Lesson", "Hours"].map((name, index) => ({
      ...{ index, name, reading: "auto", fieldClass: "internal" },
    })),
  },
};

/** The tables without any rows. `wasOlder`: the file has come from version 0, which leaves quotes around three names. */
export function createTables(db: DatabaseSync, version: OldVersion, wasOlder = false): void {
  const number = numberOf(version);
  for (const [table, columns] of Object.entries(number === 0 ? RECORDS_0 : RECORDS_1)) {
    db.exec(`CREATE TABLE ${wasOlder ? `new_${table}` : table} (${columns}) STRICT`);
    if (wasOlder) db.exec(`ALTER TABLE new_${table} RENAME TO ${table}`);
  }
  db.exec(OTHERS_0);
  for (let added = 2; added <= number; added++) db.exec(ADDED[added] ?? "");
  if (version === "7 joined") db.exec(SAVED_VIEWS);
  db.exec(`PRAGMA user_version = ${number}`);
}

/** Rows in every table that the version has, as people's work leaves them. All of it is made up. */
export function fillTables(db: DatabaseSync, version: OldVersion): void {
  const number = numberOf(version);
  const add = (since: number, table: string, ...rows: SQLInputValue[][]) => {
    if (number < since) return;
    for (const row of rows) {
      db.prepare(`INSERT INTO ${table} VALUES (${row.map(() => "?").join()})`).run(...row);
    }
  };
  const later = Date.now() + 3_600_000;
  const now = Date.now();
  const { owner, baker, personal } = PEOPLE;
  const everybody = ["user-owner", "user-baker", owner.id, baker.id, personal.id];

  add(0, "users", ["user-owner", "Owner", "owner"], ["user-baker", "Baker", "baker"]);
  for (const { id, name, role } of [owner, baker, personal]) add(0, "users", [id, name, role]);
  add(0, "records_version", [1, 7]);
  add(0, "orders", [0, "custom-1", "Mona", 5, 3, "18:30"], [4, "custom-2", "عمر", 2, 0, "19:05"]);
  add(0, "tasks", [0, "task-1", "Order flour", "urgent"], [3, "task-9", "تنظيف", "normal"]);
  for (const [index, id] of everybody.entries()) {
    add(0, "sessions", [tokenHash(id), id, later + index]);
    add(0, "views", [id, "tasks", index + 2, index % 2 ? null : `{"of":"${id}"}`]);
    add(0, "previews", [`preview-${id}`, id, "orders", `{"said":"“${id}”"}`, now]);
    add(0, "actions", [id, `action-${id}`, `{"of":"${id}"}`, '{"n":1.50}']);
    add(2, "preferences", [id, index + 1, index % 2 ? null : 6, index % 2 ? "ar" : null]);
    if (id.startsWith("user_real")) add(3, "provider_sessions", [tokenHash(id), `sealed-${id}`]);
    add(4, "questions", [`preview-${id}`, "Only full trays\nصواني"]);
    add(5, "memories", [
      ...[`memory-${id}`, TENANT, id, 2, null, "layout", '{"key":"layout","layout":"cards"}'],
      ...[null, "stated", "2026-12-01T10:00:00.000Z"],
    ]);
    add(5, "memory_suggestions", [`suggestion-${id}`, TENANT, id, '{"changes":[]}', now]);
    add(5, "declined_suggestions", [id, "tasks", "layout"]);
    // Not from 1, so that a position that is given again would show.
    add(5, "view_decisions", [index * 10 + 5, id, "tasks", `{"n":${index}}`]);
    add(5, "temporary_views", [id, "orders", '{"for":"now"}', later]);
    add(5, "preview_subjects", [`preview-${id}`, '["quantity"]']);
    add(6, "provider_requests", [id, "model", now], [id, "model", now], [id, "speech", now - 5]);
  }
  add(3, "sign_ins", ["state", "verifier", later]);
  if (number < 7) return;

  const columns = ["Lesson", "Hours"];
  const read = { Lesson: "read", Hours: "read" };
  const policy = (id: string, ...to: object[]) =>
    JSON.stringify({
      ...{ grants: to.map((one) => ({ to: one, fields: read, rows: "all" })) },
      ...{
        fieldClasses: { Lesson: "internal", Hours: "internal" },
        tenantId: TENANT,
        datasetId: id,
      },
    });
  // #48 gave an import to every owner. Since then it belongs to the person who brought it in.
  const isJoined = version === "7 joined";
  const importer = isJoined ? { userId: owner.id } : { role: "owner" };
  const datasets: [string, string, object[]][] = [
    ["lessons", "Lessons", [importer]],
    ["shared", "دروس", [importer, { role: "baker" }]],
    ...(isJoined
      ? ([["own", "Of a personal account", [{ userId: personal.id }]]] as [
          string,
          string,
          object[],
        ][])
      : []),
  ];
  for (const [id, title, to] of datasets) {
    add(7, "datasets", [TENANT, id, title, "import", 2, policy(id, ...to), 2]);
    for (const version of [1, 2]) {
      const rows = JSON.stringify([
        ["Violin", "3"],
        ["Piano", "5"],
        ["Violin", "2"],
        ["عود", null],
        ["Piano", String(version)],
      ]);
      add(7, "dataset_versions", [TENANT, id, version, JSON.stringify(columns), rows, "{}", now]);
    }
  }
  if (!isJoined) {
    const { importId, request } = CONFIRMED;
    add(7, "actions", [
      ...[owner.id, request.actionId, JSON.stringify({ ...request, importId })],
      // Since then an answer also says whose the dataset is, and whether others can use it.
      '{"id":"lessons","title":"Lessons","version":1,"source":"import"}',
    ]);
  }
  const file = { columns: [{ name: "Fee", renamed: false }], rows: [["1"], ["2"]] };
  const importers = isJoined ? [owner.id, personal.id] : [owner.id];
  for (const id of importers) {
    add(7, "dataset_imports", [`import-${id}`, TENANT, id, JSON.stringify(file), now]);
    const mine = id === owner.id ? "lessons" : "own";
    const state = {
      ...{ turns: [{ from: "person", text: "How many?" }], previousPlan: { kind: "summary" } },
      // Added when the branches were joined, for answers that can be kept.
      ...(isJoined && { answers: [{ id: "answer", plan: { kind: "summary" }, canKeep: true }] }),
      ...{ chosen: [], open: null },
    };
    add(7, "dataset_conversations", [
      ...[`chat-${id}`, TENANT, id, mine, 3, JSON.stringify(state), later],
    ]);
    if (isJoined) {
      add(7, "saved_views", [
        ...[`kept-${id}`, TENANT, id, mine, 1, "Kept", "auto", '{"plan":{}}', now],
      ]);
    }
  }
}

/** A whole file, closed again, so that nothing of it is left in a journal beside it. */
export function createOldDatabase(path: string, version: OldVersion, wasOlder = false): void {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL");
  createTables(db, version, wasOlder);
  fillTables(db, version);
  db.close();
}

/** The statements of a text one by one, so that a test can stop between any two of them. */
export const statementsOf = (sql: string): string[] =>
  sql
    .split(/;\s*\n/)
    .map((statement) => statement.trim())
    .filter((statement) => statement !== "");
