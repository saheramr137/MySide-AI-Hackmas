import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { baker, bakeryOrders, genericTasks, owner } from "@myside/contracts/fixtures";

export type Database = DatabaseSync;

// Orders deliberately have no price or payment column: what is not stored cannot leak.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'baker'))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS records_version (
    only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
    version INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS orders (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    customer TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    completed INTEGER NOT NULL CHECK (completed BETWEEN 0 AND quantity),
    pickup_time TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS tasks (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    priority TEXT NOT NULL CHECK (priority IN ('normal', 'urgent'))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS views (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    version INTEGER NOT NULL,
    spec TEXT,
    PRIMARY KEY (user_id, workspace)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS previews (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    response TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS actions (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    action_id TEXT NOT NULL,
    request TEXT NOT NULL,
    response TEXT NOT NULL,
    PRIMARY KEY (user_id, action_id)
  ) STRICT;
`;

/** Opens the database, creating and filling it with the synthetic demo data the first time. */
export function openDatabase(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true });
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  transaction(db, () => {
    db.exec(SCHEMA);
    if (!db.prepare("SELECT 1 FROM records_version").get()) seed(db);
  });
  return db;
}

function seed(db: Database): void {
  db.exec("INSERT INTO records_version VALUES (1, 1)");
  const addUser = db.prepare("INSERT INTO users VALUES (?, ?, ?)");
  for (const { user, role } of [owner, baker]) addUser.run(user.id, user.name, role);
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

/** Runs everything or nothing. Writers wait for each other, so what is read stays true until commit. */
export function transaction<T>(db: Database, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
