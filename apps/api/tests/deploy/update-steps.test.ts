import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createOldDatabase } from "../old-databases.js";

/*
 * Runs the steps of docs/api/deployment.md as they are written there, in a home directory of its own. The commands of the Sprite
 * are stand-ins that only write down that they were called. The copy of the database is a real one.
 *
 * What counts is what the service would be started with, because a server that finds no database makes an empty one. So after
 * anything that fails, either nothing has changed, or the service stays stopped and nothing is lost.
 */

const root = join(import.meta.dirname, "../../../..");
const guide = readFileSync(join(root, "docs/api/deployment.md"), "utf8").replaceAll("\r\n", "\n");
/** The commands of a step, which begins with this in bold. */
const commandsOf = (step: string) =>
  new RegExp(`\\*\\*${step}[^]*?\n\`\`\`sh\n([^]*?)\n\`\`\``).exec(guide)?.[1] ?? "";

// On Windows, "bash" alone can be that of a virtual machine, which does not see these files.
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "/bin/bash";

// Each test starts several programs, which takes long on a busy machine.
const options = { timeout: 20_000 };

const orders = (path: string) => {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db.prepare("SELECT count(*) AS n FROM orders").get()?.n;
  } finally {
    db.close();
  }
};

/** Only a check of the whole file finds this: it opens, and its tables are listed. */
const damageInside = (path: string) => {
  const db = new DatabaseSync(path, { readOnly: true });
  const page = db.prepare("SELECT rootpage AS n FROM sqlite_schema WHERE name = 'orders'").get()?.n;
  const size = db.prepare("PRAGMA page_size").get()?.page_size;
  db.close();
  writeFileSync(
    path,
    readFileSync(path).fill(0, (Number(page) - 1) * Number(size), Number(page) * Number(size)),
  );
};

describe.skipIf(!existsSync(bash))("the steps to update a Sprite by hand", options, () => {
  let home: string;
  let live: string;
  let standIns: Record<string, string>;
  const standIn = (name: string, does: string) => void (standIns[name] = does);
  /** Does what the real command does, except with these arguments. */
  const failing = (name: string, pattern: string, does = "") =>
    standIn(name, `case "$*" in ${pattern}) ${does} return 1;; esac; command ${name} "$@"`);
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "myside-steps-"));
    for (const dir of ["myside", "myside-next/apps/api/deploy", "myside-data"]) {
      mkdirSync(join(home, dir), { recursive: true });
    }
    writeFileSync(join(home, "myside/which"), "old");
    writeFileSync(join(home, "myside-next/which"), "new");
    cpSync(
      join(root, "apps/api/deploy/backup.ts"),
      join(home, "myside-next/apps/api/deploy/backup.ts"),
    );
    standIns = {
      // Which version a start would run is what counts.
      "sprite-env": 'echo "$* $(cat ~/myside/which)" >> ~/calls',
      ...{ git: "echo abc1234", pgrep: "true", curl: "true", sleep: "true", readlink: "true" },
    };
    live = join(home, "myside-data/myside.db");
    createOldDatabase(live, 6);
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const change = (sql: string) => {
    const db = new DatabaseSync(live);
    db.exec(sql);
    db.close();
  };

  /** As if somebody had pasted them. */
  const run = (commands: string) => {
    const functions = Object.entries(standIns).map(([name, does]) => `${name}() { ${does}; }\n`);
    const input = `export HOME="$PWD"\n${functions.join("")}${commands}\n`;
    const PATH = dirname(process.execPath) + delimiter + (process.env.PATH ?? "");
    const { stdout, stderr } = spawnSync(bash, ["--noprofile", "--norc"], {
      ...{ input, cwd: home, encoding: "utf8", env: { ...process.env, PATH } },
    });
    return stdout + stderr;
  };
  const calls = () => {
    const file = join(home, "calls");
    return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
  };
  const copies = () => {
    const dir = join(home, "myside-data/backups");
    return existsSync(dir) ? readdirSync(dir).map((name) => join(dir, name)) : [];
  };
  const isOld = () => readFileSync(join(home, "myside/which"), "utf8") === "old";
  const isEmpty = (name: string) => statSync(join(home, name)).size === 0;
  /** Every file with what is in it, except the calls, and what SQLite leaves beside a file that was only read. */
  const files = () =>
    Object.fromEntries(
      (readdirSync(home, { recursive: true }) as string[])
        .map((name) => name.replaceAll("\\", "/"))
        .filter((name) => name !== "calls" && statSync(join(home, name)).isFile())
        .filter((name) => !name.endsWith("-shm") && !(name.endsWith("-wal") && isEmpty(name)))
        .sort()
        .map((name) => [
          name,
          createHash("sha256")
            .update(readFileSync(join(home, name)))
            .digest("hex"),
        ]),
    );

  test("switch only after the database was copied while nobody writes", () => {
    run(commandsOf("5. Switch."));
    expect(calls()).toEqual(["service stop http old", "service start http new"]);
    expect(copies()).toHaveLength(1);
    expect(orders(copies()[0] ?? "")).toBe(2);
    expect(readFileSync(join(home, "myside-abc1234/which"), "utf8")).toBe("old");
  });

  test.each<[string, () => void]>([
    ["is damaged", () => writeFileSync(live, "not a database".repeat(99))],
    ["is damaged inside", () => damageInside(live)],
    ["is not there", () => rmSync(live)],
    ["is empty", () => writeFileSync(live, "")],
    [
      "misses something that a record refers to",
      () => change("PRAGMA foreign_keys = OFF; INSERT INTO sessions VALUES ('a', 'nobody', 1)"),
    ],
  ])("do not switch if the database %s, and start nothing with it", (_what, damage) => {
    damage();
    const before = files();
    const said = run(commandsOf("5. Switch."));
    expect(calls()).toEqual(["service stop http old"]);
    expect(files()).toEqual(before);
    expect(said).toMatch(/FAILED/);
    expect(said).toMatch(/NOT SWITCHED.*STAYS STOPPED/);
  });

  test.each<[string, () => void]>([
    // Such as on a full disk.
    ["it cannot be written", () => failing("node", "*backup.ts*", "echo FAILED;")],
    // The version before has worked with it until now. Only a new one could refuse it.
    [
      "a value is not allowed",
      () => change("PRAGMA ignore_check_constraints = ON; UPDATE users SET role = 'admin'"),
    ],
  ])(
    "do not switch without a copy, because %s: the version before starts again",
    (_what, prepare) => {
      prepare();
      const before = files();
      const said = run(commandsOf("5. Switch."));
      expect(calls()).toEqual(["service stop http old", "service start http old"]);
      expect(files()).toEqual(before);
      expect(said).toMatch(/FAILED/);
      expect(said).toMatch(/NOT SWITCHED.*runs again/);
    },
  );

  test("say so, if the version before does not start again either", () => {
    failing("node", "*backup.ts*", "echo FAILED;");
    standIn("sprite-env", 'echo "$*" >> ~/calls; [ "$2" != start ]');
    expect(run(commandsOf("5. Switch."))).toMatch(/NOT SWITCHED.*does not start/);
    expect(calls()).toEqual(["service stop http", "service start http"]);
    expect(isOld()).toBe(true);
  });

  test.each<[string, string[], () => void]>([
    ["the version before cannot be named", [], () => standIn("git", "return 1")],
    ["its name is taken", [], () => mkdirSync(join(home, "myside-abc1234"))],
    ["there is no new version", [], () => rmSync(join(home, "myside-next"), { recursive: true })],
    [
      "the service cannot be stopped",
      ["service stop http"],
      () => standIn("sprite-env", 'echo "$*" >> ~/calls; [ "$2" != stop ]'),
    ],
    ["the server does not end", ["service stop http old"], () => standIn("pgrep", "echo 1")],
  ])("change nothing if %s", (_what, called, prepare) => {
    prepare();
    const before = files();
    const said = run(commandsOf("5. Switch."));
    expect(calls()).toEqual(called);
    expect(files()).toEqual(before);
    expect(said).toMatch(/NOT SWITCHED.*Nothing was changed/);
  });

  test.each([
    ["the old directory cannot be moved", '"myside myside-abc1234"'],
    ["the new directory cannot be moved", '"myside-next myside"'],
  ])("start nothing if %s, and leave the old one in place", (_what, move) => {
    failing("mv", move);
    const before = files();
    const said = run(commandsOf("5. Switch."));
    expect(calls()).toEqual(["service stop http old"]);
    const [copy = ""] = copies();
    expect(orders(copy)).toBe(2);
    rmSync(copy);
    expect(files()).toEqual(before);
    expect(said).toMatch(/NOT SWITCHED.*STAYS STOPPED/);
  });

  test("do not try the new version on a database that it has made itself, if there is no copy", () => {
    // Only what the step would start, and not a server.
    const started = commandsOf("4. Try the new version on another copy,").replace(
      /node --env-file.*server\.js &/,
      "echo STARTED",
    );
    expect(started).toMatch(/STARTED/);
    const steps = started.replaceAll("/tmp/", "~/");
    expect(run(`export BACKUP=~/nothing.db\n${steps}`)).not.toMatch(/STARTED/);
    expect(run(`export BACKUP=~/myside-data/myside.db\n${steps}`)).toMatch(/STARTED/);
  });

  describe("to go back", () => {
    const names = "export PREVIOUS=myside-abc1234 BACKUP=~/myside-data/backups/stopped.db";
    const goBack = (from = names) => run(`${from}\n${commandsOf("To go back,")}`);
    let backup: string;
    /** What was set aside of the data. */
    const aside = (name: string) => {
      const found = Object.keys(files()).filter(
        (file) => file.startsWith("myside-data/failed/") && file.endsWith(`/${name}`),
      );
      expect(found).toHaveLength(1);
      return join(home, found[0] ?? "");
    };

    /** After step 5. Somebody has added an order, and the server was ended before that reached the file itself. */
    beforeEach(() => {
      renameSync(join(home, "myside"), join(home, "myside-abc1234"));
      renameSync(join(home, "myside-next"), join(home, "myside"));
      backup = join(home, "myside-data/backups/stopped.db");
      mkdirSync(dirname(backup));
      change("PRAGMA journal_mode = DELETE"); // As in every copy that the guide makes.
      renameSync(live, backup);
      const elsewhere = join(home, "elsewhere.db");
      cpSync(backup, elsewhere);
      const db = new DatabaseSync(elsewhere);
      db.exec(`PRAGMA journal_mode = WAL;
        INSERT INTO orders (id, customer, quantity, completed, pickup_time) VALUES ('later', 'Later', 1, 0, '10:00')`);
      for (const end of ["", "-wal"]) cpSync(elsewhere + end, live + end);
      db.close();
      rmSync(elsewhere);
      writeFileSync(`${live}-shm`, "");
      mkdirSync(join(home, "myside-data/demos"));
      writeFileSync(join(home, "myside-data/demos/visitor.db"), "a demonstration");
    });

    test("start the version before with the copy, and keep everything that was there", () => {
      const before = files();
      goBack();
      expect(calls()).toEqual(["service stop http new", "service start http old"]);
      // Not even an empty file beside it, or one that was only needed on the way.
      expect(readdirSync(dirname(live)).sort()).toEqual(["backups", "failed", "myside.db"]);
      expect(orders(live)).toBe(2);
      // The order is only in the file beside the database, so it is lost if they are separated.
      expect(readdirSync(dirname(aside("myside.db"))).sort()).toEqual([
        "demos",
        "myside.db",
        "myside.db-shm",
        "myside.db-wal",
      ]);
      expect(orders(aside("myside.db"))).toBe(3);
      expect(readFileSync(aside("visitor.db"), "utf8")).toBe("a demonstration");
      expect(files()).toMatchObject({
        "myside/which": before["myside-abc1234/which"],
        "myside-data/backups/stopped.db": before["myside-data/backups/stopped.db"],
      });
      const failed = readdirSync(home).filter((name) => name.startsWith("myside-failed"));
      expect(failed).toHaveLength(1);
      expect(readFileSync(join(home, failed[0] ?? "", "which"), "utf8")).toBe("new");
    });

    test("do it with the names that step 5 has left in the console", () => {
      renameSync(join(home, "myside"), join(home, "myside-next"));
      renameSync(join(home, "myside-abc1234"), join(home, "myside"));
      run(`${commandsOf("5. Switch.")}\n${commandsOf("To go back,")}`);
      expect(calls().slice(2)).toEqual(["service stop http new", "service start http old"]);
      // Step 5 has copied the order too.
      expect(orders(live)).toBe(3);
    });

    test("do it with a copy that somebody else has made, which needs files beside it to be read", () => {
      const db = new DatabaseSync(backup);
      db.exec("PRAGMA journal_mode = WAL");
      db.close();
      // Somebody has looked at it.
      expect(orders(backup)).toBe(2);
      expect(existsSync(`${backup}-wal`)).toBe(true);
      goBack();
      expect(calls()).toEqual(["service stop http new", "service start http old"]);
      expect(orders(live)).toBe(2);
      expect(readdirSync(dirname(live)).filter((name) => name.startsWith("restored"))).toEqual([]);
    });

    test("wait until the server has ended, also when switching, because the command returns before", () => {
      renameSync(join(home, "myside"), join(home, "myside-next"));
      renameSync(join(home, "myside-abc1234"), join(home, "myside"));
      standIn("sprite-env", 'echo "$2" >> ~/calls; [ "$2" != stop ] || echo 3 > ~/left');
      // It is seen three more times.
      standIn("pgrep", 'n=$(cat ~/left); [ "$n" = 0 ] || { echo $((n - 1)) > ~/left; echo 1; }');
      standIn("sleep", 'echo "wait $1" >> ~/calls');
      run(`${commandsOf("5. Switch.")}\n${commandsOf("To go back,")}`);
      const once = ["stop", ...Array<string>(3).fill("wait 0.25"), "start", "wait 3"];
      expect(calls()).toEqual([...once, ...once]);
      expect(isOld()).toBe(true);
    });

    test("do it a second time without losing what was set aside the first time", () => {
      goBack();
      const first = files();
      renameSync(join(home, "myside"), join(home, "myside-abc1234"));
      cpSync(join(home, "myside-abc1234"), join(home, "myside"), { recursive: true });
      change("PRAGMA journal_mode = DELETE; DELETE FROM orders");
      // Not in the same second.
      standIn("date", "echo 20270101-000000");
      goBack();
      expect(files()).toMatchObject(
        Object.fromEntries(
          Object.entries(first).filter(([name]) => name.startsWith("myside-data/failed/")),
        ),
      );
      expect(orders(live)).toBe(2);
    });

    test.each<[string, () => string | void]>([
      ["the copy is not there", () => rmSync(backup)],
      ["the copy is not named", () => "export PREVIOUS=myside-abc1234; unset BACKUP"],
      ["the copy may not be complete", () => failing("cp", "*", 'command cp "$@";')],
      ["the copy is empty", () => writeFileSync(backup, "")],
      ["the copy is damaged", () => writeFileSync(backup, "not a database".repeat(99))],
      ["the copy is damaged inside", () => damageInside(backup)],
      [
        "half of the copy is missing",
        () => writeFileSync(backup, readFileSync(backup).subarray(0, 9000)),
      ],
      ["the copy is a file that is in use", () => names.replace("backups/stopped.db", "myside.db")],
      [
        "the version before is not there",
        () => rmSync(join(home, "myside-abc1234"), { recursive: true }),
      ],
      [
        "the version before is not named",
        () => names.replace("PREVIOUS=myside-abc1234", "PREVIOUS="),
      ],
      ["there is no time to name the files after", () => standIn("date", "return 1")],
      // Such as on a full disk.
      ["the copy cannot be written", () => failing("cp", "*", 'head -c 9000 "$1" > "$2";')],
    ])("do not even stop the service if %s", (_what, prepare) => {
      const from = prepare() ?? names;
      const before = files();
      const said = goBack(from);
      expect(calls()).toEqual([]);
      expect(files()).toEqual(before);
      expect(said).toMatch(/NOT GONE BACK.*Nothing was changed/);
    });

    test.each<[string, () => void]>([
      [
        "the service cannot be stopped",
        () => standIn("sprite-env", 'echo "$* $(cat ~/myside/which)" >> ~/calls; [ "$2" != stop ]'),
      ],
      ["the server does not end", () => standIn("pgrep", "echo 1")],
    ])("change nothing if %s", (_what, prepare) => {
      prepare();
      const before = files();
      const said = goBack();
      expect(calls()).toEqual(["service stop http new"]);
      expect(files()).toEqual(before);
      expect(said).toMatch(/NOT GONE BACK.*Nothing was changed/);
    });

    test.each([
      ["the new directory", '"myside myside-failed"*'],
      ["the old directory", '"myside-abc1234 myside"'],
      ["the database", '*"myside-data/myside.db "*'],
      ["the file beside the database", '*"myside-data/myside.db-wal "*'],
      ["the restored copy", '*" myside-data/myside.db"'],
    ])("start nothing if %s cannot be moved, and put everything back", (_what, move) => {
      failing("mv", move);
      const before = files();
      const said = goBack();
      expect(calls()).toEqual(["service stop http new"]);
      expect(files()).toEqual(before);
      expect(orders(live)).toBe(3);
      expect(said).toMatch(/NOT GONE BACK.*STAYS STOPPED.*everything is where it was/);
    });

    test("start nothing if it cannot be put back either, and say so", () => {
      // From the second file on, nothing can be moved any more.
      failing("mv", '*"myside-data/myside.db-wal "*|*" myside-data/"');
      const said = goBack();
      expect(calls()).toEqual(["service stop http new"]);
      expect(said).toMatch(/NOT GONE BACK.*STAYS STOPPED.*not everything could be put back/);
      expect(existsSync(aside("myside.db"))).toBe(true);
      expect(existsSync(`${live}-wal`)).toBe(true);
    });

    test("leave the data as it is, if the person decides so", () => {
      const commands = commandsOf("To go back,").replace("DATA=restore", "DATA=keep");
      run(`export PREVIOUS=myside-abc1234; unset BACKUP\n${commands}`);
      expect(calls()).toEqual(["service stop http new", "service start http old"]);
      expect(orders(live)).toBe(3);
      expect(existsSync(join(home, "myside-data/demos/visitor.db"))).toBe(true);
    });

    test("start nothing with the data as it is, if there is none", () => {
      for (const end of ["", "-wal", "-shm"]) rmSync(live + end);
      const before = files();
      const commands = commandsOf("To go back,").replace("DATA=restore", "DATA=keep");
      const said = run(`${names}\n${commands}`);
      expect(calls()).toEqual(["service stop http new"]);
      expect(files()).toEqual(before);
      expect(said).toMatch(/NOT GONE BACK.*STAYS STOPPED/);
    });

    test("put back only the data, after step 5 has found no database", () => {
      for (const end of ["", "-wal", "-shm"]) rmSync(live + end);
      goBack(names.replace("myside-abc1234", "myside"));
      expect(calls()).toEqual(["service stop http new", "service start http new"]);
      expect(orders(live)).toBe(2);
    });
  });
});

test(
  "the command that makes the copy fails if there is none, so that others can depend on it",
  options,
  () => {
    const dir = mkdtempSync(join(tmpdir(), "myside-steps-"));
    const script = join(root, "apps/api/deploy/backup.ts");
    const from = join(dir, "myside.db");
    const copy = () => spawnSync(process.execPath, [script, from, join(dir, "copy.db")]).status;
    expect(copy()).toBe(1);
    createOldDatabase(from, 6);
    expect(copy()).toBe(0);
    // Something is there already.
    expect(copy()).toBe(1);
    rmSync(dir, { recursive: true, force: true });
  },
);
